import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { MekoContractMemoryAdapter } from '../src/meko-client.mjs';
import { KestrelContextVault } from '../src/guardrail-memory.mjs';
import { runTokenEfficiencyBenchmark } from '../src/token-benchmark.mjs';
import { createVaultDashboardServer } from '../src/dashboard-server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNBOOK_PATH = path.resolve(__dirname, '..', 'fixtures', 'adlc-security-runbook.md');
const MCP_SERVER_PATH = path.resolve(__dirname, '..', 'src', 'mcp-server.mjs');

test('All 5 Meko primitives: Datapack, Promoted Collective Memory, KB Runbook, Audited Turn, and SHA-256 Artifact', async () => {
  const meko = new MekoContractMemoryAdapter();
  const vault = new KestrelContextVault({ mekoClient: meko });

  // 1. Ingest Knowledge Base runbook
  const kbUpload = await vault.ingestRunbook({ filePath: RUNBOOK_PATH });
  assert.ok(kbUpload.chunks >= 4, 'Expected runbook sections to be indexed');

  // 2. Run full attributed session turn (conversation_create -> memory_add + memory_promote -> preflightCheck -> conversation_add_message)
  const turn = await vault.runAuditedSessionTurn({
    title: 'Forge Resolver Auth Audit',
    agentId: 'agent-feature-coder',
    taskDescription: 'Update Atlassian Forge Jira resolver authorization',
    proposedDiff: 'return api.asApp().requestJira("/rest/api/3/issue/1");',
    ruleToPromote: {
      agentId: 'agent-security-reviewer',
      ruleId: 'ADLC-001',
      domain: 'atlassian-forge-security',
      severity: 'critical',
      ruleText: 'All user-facing Atlassian Forge resolvers MUST use api.asUser() with explicit permission checks instead of api.asApp().',
      rationale: 'Prevents Marketplace authorization bypass.',
    },
  });

  assert.ok(turn.conversationId);
  assert.equal(turn.promoted.promotionResult.count, 1);
  assert.equal(turn.trace.decisionStatus, 'BLOCKED_BY_MEKO_GUARDRAIL');
  assert.equal(turn.trace.violations[0].rule, 'FORGE_USER_AUTH_GUARD');
  assert.ok(turn.trace.retrievedKbCount >= 1);
  assert.match(turn.trace.artifactSha256, /^[0-9a-f]{64}$/);
  assert.equal(turn.turnReceipt.status, 'recorded');

  // 3. Verify SHA-256 artifact integrity & datapack describe
  const verify = await vault.verifyTraceIntegrity(turn.trace.traceId);
  assert.equal(verify.verified, true);
  const desc = await meko.describeDatapack();
  assert.equal(desc.collective_memory_count, 1);
  assert.equal(desc.conversation_count, 1);

  // 4. Safe api.asUser() diff is approved
  const safeTrace = await vault.preflightCheck({
    agentId: 'agent-feature-coder',
    taskDescription: 'Update Atlassian Forge Jira resolver authorization',
    proposedDiff: 'return api.asUser().requestJira("/rest/api/3/issue/1");',
  });
  assert.equal(safeTrace.decisionStatus, 'APPROVED_WITH_CONTEXT');
  assert.equal(safeTrace.violations.length, 0);
});

test('Token Efficiency Benchmark achieves >95% token reduction with 100% guardrail recall', async () => {
  const report = await runTokenEfficiencyBenchmark();
  assert.equal(report.tasks.length, 4);
  assert.equal(report.summary.recallRatePct, 100);
  assert.ok(report.summary.avgReductionPct > 95, `Expected >95% reduction, got ${report.summary.avgReductionPct}%`);
});

test('Dashboard HTTP server serves healthz, promote, preflight, trace verify, and benchmark routes', async () => {
  const { server } = createVaultDashboardServer({ mekoClient: new MekoContractMemoryAdapter() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const health = await fetch(`${base}/healthz`).then((r) => r.json());
    assert.equal(health.ok, true);

    await fetch(`${base}/api/promote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ruleId: 'ADLC-002',
        domain: 'windows-encoding',
        ruleText: 'Never write UTF-8 JSON with PowerShell Set-Content -Encoding utf8 because of BOM.',
        rationale: 'BOM breaks JSON parsers.',
      }),
    });

    const pre = await fetch(`${base}/api/preflight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskDescription: 'Write UTF-8 JSON config on Windows PowerShell',
        proposedDiff: 'Set-Content config.json -Encoding utf8',
      }),
    }).then((r) => r.json());
    assert.equal(pre.decisionStatus, 'BLOCKED_BY_MEKO_GUARDRAIL');
    assert.equal(pre.violations[0].rule, 'NO_UTF8_BOM_GUARD');

    const ver = await fetch(`${base}/api/verify/${pre.traceId}`).then((r) => r.json());
    assert.equal(ver.verified, true);
  } finally {
    server.close();
  }
});

test('Stdio MCP server handles initialize, tools/list, and tools/call end-to-end', async () => {
  const child = spawn(process.execPath, [MCP_SERVER_PATH], {
    env: { ...process.env, MEKO_URL: '', MEKO_TOKEN: '' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = [];
  let buf = '';
  const waitForId = (targetId) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for MCP id=${targetId}`)), 5000);
      const check = () => {
        const idx = responses.findIndex((r) => r.id === targetId);
        if (idx >= 0) {
          clearTimeout(timer);
          resolve(responses[idx]);
        }
      };
      child.stdout.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          if (line.trim()) responses.push(JSON.parse(line));
        }
        check();
      });
      check();
    });

  try {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n');
    const init = await waitForId(1);
    assert.equal(init.result.serverInfo.name, 'kestrel-context-vault');

    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\n');
    const list = await waitForId(2);
    const names = list.result.tools.map((t) => t.name);
    assert.deepEqual(names, ['vault_promote_rule', 'vault_preflight_check', 'vault_verify_trace']);

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'vault_promote_rule',
          arguments: {
            ruleId: 'MCP-001',
            domain: 'database-security',
            ruleText: 'Use parameterized SQL queries to prevent SQL injection.',
            rationale: 'Zero interpolation policy.',
          },
        },
      }) + '\n',
    );
    const prom = await waitForId(3);
    assert.ok(JSON.parse(prom.result.content[0].text).ruleId === 'MCP-001');

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'vault_preflight_check',
          arguments: {
            taskDescription: 'Add parameterized SQL lookup',
            proposedDiff: 'const q = `SELECT * FROM users WHERE id = ${userId}`;',
          },
        },
      }) + '\n',
    );
    const checkRes = await waitForId(4);
    const trace = JSON.parse(checkRes.result.content[0].text);
    assert.equal(trace.decisionStatus, 'BLOCKED_BY_MEKO_GUARDRAIL');
    assert.equal(trace.violations[0].rule, 'SQL_PARAM_GUARD');

    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'vault_verify_trace', arguments: { traceId: trace.traceId } },
      }) + '\n',
    );
    const verRes = await waitForId(5);
    assert.equal(JSON.parse(verRes.result.content[0].text).verified, true);
  } finally {
    child.kill();
  }
});
