# Kestrel Context Vault — Cross-Agent ADLC Memory Governance & Audit Replay (Powered by YugabyteDB Meko)

Built for **ContextCon: Remember Everything** (YugabyteDB × Meko), tackling three core agentic infrastructure tracks simultaneously:

1. **Coding Agents & ADLC (Shared Collective Memory)**: Agent A (Security/Architecture Reviewer) promotes verified engineering guardrails into a governed **Meko Datapack** (`memory_add` + `memory_promote`); Agent B (Feature Coder in a completely separate session/tool) queries Meko (`context_search`) before editing and automatically blocks unsafe regressions (Atlassian Forge `api.asApp()` auth bypass, PowerShell UTF-8 BOM corruption, unparameterized YugabyteDB SQL).
2. **Auditability (Tamper-Evident Decision Traces)**: Every preflight decision logs native Meko conversation attribution (`conversation_create` -> `memory_add` -> `conversation_add_message` with `plan` & `reasoning`) AND stores a SHA-256 content-addressed JSON trace (`artifact_put` / `artifact_get`).
3. **Token Efficiency**: Quantitative benchmark (`npm run bench`) comparing full raw session replay (`11,950` tokens/task) against Meko targeted datapack retrieval (`69` tokens/task) — cutting prompt context tokens by **-99.43%** while maintaining **100% critical guardrail recall**.

## All 5 Meko Primitives Integrated

| Meko Primitive | MCP Tools Used | Role in Kestrel Context Vault |
| :--- | :--- | :--- |
| **Datapacks** | `datapack_describe`, `datapack_metrics` | Project isolation & context efficiency telemetry |
| **Collective Memory** | `memory_add`, `memory_promote`, `context_search` | Cross-agent guardrail sharing (`Agent A -> Agent B`) |
| **Knowledge Base** | `knowledgebase_upload_file`, `knowledgebase_search` | Synthetic ADLC security runbook (`fixtures/adlc-security-runbook.md`) |
| **Conversations & Traces** | `conversation_create`, `conversation_add_message` | Native turn-attributed `plan` & `reasoning` audit timeline |
| **SHA-256 Artifacts** | `artifact_put`, `artifact_get` | Tamper-evident decision trace verification |

## Quick Start

### 1. Run Offline Unit, Dashboard, Stdio MCP Tests & Token Benchmark
```bash
npm test
npm run bench
npm start
# Open http://127.0.0.1:7878
```

### 2. Run Live 5-Primitive Integration Test Against Real YugabyteDB Meko
```bash
# On Linux / WSL2 / macOS:
curl -fsSL https://mekodata.ai/install.sh | sh
meko start
export MEKO_URL=http://127.0.0.1:7777
export MEKO_TOKEN=$(meko token)
npm run test:live
npm start
```

### 3. Connect via Stdio MCP Client (Claude Code / Cursor / Codex)
```bash
MEKO_URL=http://127.0.0.1:7777 MEKO_TOKEN=$(meko token) npm run mcp
```

## License

Apache-2.0 — see [LICENSE](LICENSE).
