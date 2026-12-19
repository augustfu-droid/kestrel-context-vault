import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MekoLiveClient } from '../src/meko-client.mjs';
import { KestrelContextVault } from '../src/guardrail-memory.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RUNBOOK_WIN_PATH = path.resolve(__dirname, '..', 'fixtures', 'adlc-security-runbook.md');

function toWslPathIfWindows(p) {
  if (/^[A-Za-z]:\\/.test(p)) {
    const drive = p[0].toLowerCase();
    return '/mnt/' + drive + p.slice(2).replace(/\\/g, '/');
  }
  return p;
}

test('Live integration test against real YugabyteDB Meko server exercising ALL 5 primitives', async (t) => {
  const meko = new MekoLiveClient({
    baseUrl: process.env.MEKO_URL || 'http://127.0.0.1:7777',
    token: process.env.MEKO_TOKEN || '',
  });

  let health;
  try {
    health = await meko.healthz();
  } catch {
    t.skip('Local Meko server not reachable on MEKO_URL (http://127.0.0.1:7777). Start Meko with `meko start` and set MEKO_TOKEN.');
    return;
  }
  assert.equal(health.ok, true);

  // 1. Datapack describe
  const desc = await meko.describeDatapack();
  assert.ok(desc && (desc.id || desc.datapack_id), `Expected datapack metadata, got: ${JSON.stringify(desc)}`);
  const datapackId = desc.id || desc.datapack_id;

  const vault = new KestrelContextVault({ mekoClient: meko, datapackId });

  // 2. Knowledge Base file ingestion (using WSL2-visible path if running from Windows host)
  const kbPath = process.env.MEKO_RUNBOOK_PATH || toWslPathIfWindows(RUNBOOK_WIN_PATH);
  const kbRes = await vault.ingestRunbook({ filePath: kbPath });
  assert.ok(kbRes && !kbRes.error, `Expected KB upload success, got: ${JSON.stringify(kbRes)}`);

  // 3 + 4 + 5. Full audited turn: conversation_create -> memory_add + memory_promote -> context_search -> artifact_put -> conversation_add_message
  const turn = await vault.runAuditedSessionTurn({
    title: 'ContextCon Live 5-Primitive Verification',
    agentId: 'kestrel-live-coder',
    taskDescription: 'Atlassian Forge Jira resolver api.asUser authorization check',
    proposedDiff: 'return api.asApp().requestJira("/rest/api/3/issue/LIVE-2");',
    ruleToPromote: {
      agentId: 'kestrel-live-reviewer',
      ruleId: 'LIVE-ADLC-001',
      domain: 'atlassian-forge-security',
      severity: 'critical',
      ruleText: 'All user-facing Atlassian Forge resolvers MUST use api.asUser() with explicit permission checks instead of api.asApp().',
      rationale: 'Live 5-primitive ContextCon Meko verification.',
    },
  });

  assert.ok(turn.conversationId, 'Expected real Meko conversation_id');
  assert.ok(turn.trace.artifactId, 'Expected real Meko artifact_id');
  assert.match(turn.trace.artifactSha256, /^[0-9a-f]{64}$/);
  assert.ok(turn.turnReceipt && !turn.turnReceipt.error, `Expected conversation_add_message success, got: ${JSON.stringify(turn.turnReceipt)}`);

  // Verify SHA-256 content-addressed artifact_get round-trip
  const verified = await vault.verifyTraceIntegrity(turn.trace.traceId);
  assert.equal(verified.verified, true);

  // Verify Knowledge Base search call executes cleanly
  const kbSearch = await meko.searchKnowledgeBase({
    query: 'Atlassian Forge api.asUser authorization',
    datapackId,
    conversationId: turn.conversationId,
    limit: 3,
  });
  assert.ok(kbSearch && Array.isArray(kbSearch.results), `Expected KB search results array, got: ${JSON.stringify(kbSearch)}`);

  // Verify Datapack metrics
  const metrics = await meko.getDatapackMetrics({ datapackId });
  assert.ok(metrics && metrics.datapack_id, 'Expected datapack_metrics response from live Meko');
});
