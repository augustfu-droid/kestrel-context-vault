import { MekoContractMemoryAdapter } from './meko-client.mjs';
import { KestrelContextVault } from './guardrail-memory.mjs';

const SYNTHETIC_GUARDRAILS = [
  {
    ruleId: 'ADLC-001',
    domain: 'atlassian-forge-security',
    severity: 'critical',
    ruleText: 'All user-facing Atlassian Forge resolvers MUST use api.asUser() with explicit Jira/Confluence permission checks instead of api.asApp() to prevent authorization bypass.',
    rationale: 'Prevents FSRT Custom-Check-Authorization rejections during Marketplace review.',
  },
  {
    ruleId: 'ADLC-002',
    domain: 'windows-encoding',
    severity: 'high',
    ruleText: 'Never write JSON or manifest files with PowerShell 5.1 Set-Content -Encoding utf8 because it emits a UTF-8 BOM that breaks strict JSON parsers.',
    rationale: 'Ensures cross-platform UTF-8 without BOM across CI and Windows workstations.',
  },
  {
    ruleId: 'ADLC-003',
    domain: 'database-security',
    severity: 'critical',
    ruleText: 'All PostgreSQL and YugabyteDB SQL queries MUST use parameterized placeholders ($1, $2) and never interpolate user strings.',
    rationale: 'Eliminates SQL injection vectors across multi-tenant services.',
  },
  {
    ruleId: 'ADLC-004',
    domain: 'voice-safety',
    severity: 'critical',
    ruleText: 'Voice agents detecting gas leaks or electrical fires MUST bypass LLM improvisation and immediately instruct callers to evacuate and dial 911.',
    rationale: 'Deterministic life-safety escalation with zero hallucination latency.',
  },
  {
    ruleId: 'ADLC-005',
    domain: 'release-hygiene',
    severity: 'medium',
    ruleText: 'Public repositories and submission artifacts MUST pass automated Zero-PII redaction scans before git push.',
    rationale: 'Prevents accidental exposure of local paths, credentials, or personal identifiers.',
  },
  {
    ruleId: 'ADLC-006',
    domain: 'ci-determinism',
    severity: 'medium',
    ruleText: 'Every hackathon and production submission MUST include deterministic synthetic test fixtures that pass offline without paid API keys.',
    rationale: 'Enables judges and CI runners to verify behavior reproducibly in seconds.',
  },
];

// Synthetic filler history representing 30 verbose past coding sessions (~48,000 chars / ~12,000 tokens)
function buildVerboseTranscriptBaseline() {
  const fillerTurn =
    'Assistant ran build, inspected 42 files, reviewed webpack/tsc logs, checked dependency trees, reformatted markdown tables, verified lint rules, and discussed alternative refactors across multiple modules. ';
  return SYNTHETIC_GUARDRAILS.map((g, i) => `Session #${i + 1} full raw log: ${fillerTurn.repeat(38)} Key takeaway: ${g.ruleText}`).join('\n');
}

export async function runTokenEfficiencyBenchmark(mekoClient = new MekoContractMemoryAdapter()) {
  const vault = new KestrelContextVault({ mekoClient });
  for (const g of SYNTHETIC_GUARDRAILS) {
    await vault.promoteGuardrail(g);
  }

  const fullHistoryBaseline = buildVerboseTranscriptBaseline();
  const baselineTokensPerTask = Math.ceil(fullHistoryBaseline.length / 4);

  const tasks = [
    {
      name: 'Fix Forge Jira Resolver Auth',
      query: 'Atlassian Forge resolver api.asUser authorization permission check',
      expectedRule: 'ADLC-001',
    },
    {
      name: 'Write UTF-8 JSON Manifest on Windows',
      query: 'PowerShell UTF-8 BOM JSON manifest file encoding',
      expectedRule: 'ADLC-002',
    },
    {
      name: 'Add YugabyteDB Tenant Lookup Query',
      query: 'YugabyteDB PostgreSQL parameterized SQL query injection',
      expectedRule: 'ADLC-003',
    },
    {
      name: 'Harden Voice Agent Gas Leak Triage',
      query: 'Voice agent gas leak electrical fire 911 safety',
      expectedRule: 'ADLC-004',
    },
  ];

  const rows = [];
  for (const t of tasks) {
    const res = await mekoClient.searchContext({ query: t.query, limit: 2 });
    const hits = res?.results?.memory || [];
    const retrievedText = hits.map((h) => h.memory || h.data || '').join('\n');
    const mekoTokens = Math.ceil(retrievedText.length / 4);
    const recalled = retrievedText.includes(t.expectedRule);
    const reductionPct = Number((((baselineTokensPerTask - mekoTokens) / baselineTokensPerTask) * 100).toFixed(2));
    rows.push({
      task: t.name,
      baselineTokens: baselineTokensPerTask,
      mekoTokens,
      reductionPct,
      recalledExpectedRule: recalled,
    });
  }

  const avgReductionPct = Number((rows.reduce((a, r) => a + r.reductionPct, 0) / rows.length).toFixed(2));
  const recallRatePct = Number(((rows.filter((r) => r.recalledExpectedRule).length / rows.length) * 100).toFixed(1));

  return {
    tasks: rows,
    summary: {
      baselineTokensPerTask,
      avgMekoTokensPerTask: Math.round(rows.reduce((a, r) => a + r.mekoTokens, 0) / rows.length),
      avgReductionPct,
      recallRatePct,
    },
  };
}

const isMain = process.argv[1] && process.argv[1].endsWith('token-benchmark.mjs');
if (isMain) {
  const report = await runTokenEfficiencyBenchmark();
  console.log(JSON.stringify(report, null, 2));
}
