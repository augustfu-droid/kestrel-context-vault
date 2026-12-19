# ContextCon: Remember Everything — Submission Draft (`Kestrel Context Vault`)

> **Status**: Public repo LIVE at https://github.com/augustfu-droid/kestrel-context-vault (Apache-2.0, Zero-PII, GitHub Actions CI green). Ready for YouTube demo upload & HackerEarth `Submit your project`.

## Project Name & Tagline
- **Project Name**: `Kestrel Context Vault`
- **Tagline**: Cross-Agent ADLC Memory Governance, Tamper-Evident Decision Traces & 99.4% Token-Efficient Preflight Engine powered by YugabyteDB Meko.
- **Target Tracks**:
  1. **Coding Agents & ADLC** (Shared project memory across independent coding agents)
  2. **Auditability** (Tamper-evident SHA-256 decision traces + Meko native turn attribution)
  3. **Token Efficiency** (Measured `-99.43%` context token reduction with `100%` critical rule recall)
  4. **Special Prize Target**: **Best Use of Shared Memory (`$1,000`)** via real `memory_promote` collective memory!

## Problem Statement
Modern AI coding teams run multiple independent agents across IDEs and terminals (Claude Code, Codex, Cursor, custom MCP agents). Each session starts from a blank slate: a security bug caught by Agent A in a review session gets re-introduced by Agent B an hour later. Dumping full raw session transcripts into every prompt bloats context to `11,950+` tokens per task, spikes latency and cost, and still leaves zero cryptographic audit trail proving *why* an agent accepted or rejected a diff.

## How Kestrel Context Vault Uses All 5 Meko Primitives (30% Judging Weight)
1. **Governed Datapacks (`datapack_describe`, `datapack_metrics`)**: Isolates each engineering project's rules, runbooks, and efficiency metrics in a single YugabyteDB-backed Meko Datapack.
2. **Collective Shared Memory (`memory_add` + `memory_promote` + `context_search`)**: Agent A (Security Reviewer) captures verified engineering guardrails and promotes them to Collective Memory (`memory_promote`). Agent B (Feature Coder in a completely separate session) queries Meko via `context_search` before modifying code and deterministically blocks regressions (e.g., Atlassian Forge `api.asApp()` auth bypass, Windows PowerShell UTF-8 BOM corruption, unparameterized YugabyteDB SQL).
3. **Knowledge Base (`knowledgebase_upload_file` + `knowledgebase_search`)**: Ingests the team's markdown security runbook (`fixtures/adlc-security-runbook.md`) for hybrid semantic/keyword retrieval alongside promoted memories.
4. **Native Decision Traces (`conversation_create` + `conversation_add_message`)**: Follows Meko's exact turn-attribution ordering (`conversation_create` -> `memory_add` / `context_search` -> `conversation_add_message` with `plan` and `reasoning` fields) so Meko's built-in Web UI displays the full causal chain of retrieved memories and tool calls per turn.
5. **Tamper-Evident SHA-256 Artifacts (`artifact_put` + `artifact_get`)**: Every preflight verdict is persisted as a content-addressed JSON trace in Meko's artifact store and cryptographically verified via SHA-256 hash on replay.

## Measured Benchmark Results (`npm run bench`)
| Engineering Task | Raw Transcript Baseline | Meko Targeted Slice | Token Reduction | Expected Rule Recalled |
| :--- | :---: | :---: | :---: | :---: |
| Fix Forge Jira Resolver Auth (`ADLC-001`) | 11,950 tokens | 78 tokens | **-99.35%** | PASS |
| Write UTF-8 JSON Manifest on Windows (`ADLC-002`) | 11,950 tokens | 69 tokens | **-99.42%** | PASS |
| Add YugabyteDB Tenant Lookup Query (`ADLC-003`) | 11,950 tokens | 61 tokens | **-99.49%** | PASS |
| Harden Voice Agent Gas Leak Triage (`ADLC-004`) | 11,950 tokens | 66 tokens | **-99.45%** | PASS |
| **Average** | **11,950 tokens** | **69 tokens** | **-99.43%** | **100%** |

## `<4m` Demo Video Shot List & Narration Script (Zero-PII)
- **0:00–0:35 (Hook & Problem)**: Show the blank-slate multi-agent problem — Agent A fixes an `api.asApp()` authorization flaw, Agent B in a fresh session re-introduces it. Show `meko status` running live on `127.0.0.1:7777`.
- **0:35–1:30 (Live 5-Primitive Demo on Web Dashboard)**: Open `http://127.0.0.1:7878` connected to live Meko. Click **Promote Rule to Meko Datapack** as Agent A -> click **Run Preflight (Unsafe Diff)** as Agent B -> watch `BLOCKED_BY_MEKO_GUARDRAIL` fire with real `artifact_id` & 64-char SHA-256 hash -> click **Test Safe `api.asUser()` Diff** -> `APPROVED_WITH_CONTEXT`.
- **1:30–2:25 (Meko Native Web UI Proof)**: Switch to Meko's own Web UI (`http://127.0.0.1:7777`) showing the real promoted collective memory, ingested runbook in Knowledge Base, attributed Conversation Decision Trace (`plan` + `reasoning`), and `datapack_metrics`.
- **2:25–3:15 (Stdio MCP + Live Tests + Token Benchmark)**: Run `npm test`, `npm run bench` (`-99.43%` tokens, `100%` recall), and `npm run test:live` (all 5 real Meko primitives passing in `<200ms`).
- **3:15–3:45 (Commercial Vision)**: Explain how Kestrel Context Vault ships as an Apache-2.0 open-core MCP server for Claude Code, Cursor, and Codex teams, turning Meko Datapacks into an auditable CI/CD guardrail layer.
