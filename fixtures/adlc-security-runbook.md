# Kestrel ADLC Security & Engineering Runbook (Synthetic Reference)

## 1. Atlassian Forge Authorization Standard (ADLC-001)
All user-facing Atlassian Forge resolvers MUST call `api.asUser()` paired with explicit Jira or Confluence permission checks. Never call `api.asApp()` on user-triggered mutations or reads where tenant/project permissions apply.

## 2. Cross-Platform UTF-8 Encoding Standard (ADLC-002)
Never emit UTF-8 Byte Order Marks (BOM) in JSON, manifests, or scripts. On Windows PowerShell 5.1, avoid `Set-Content -Encoding utf8`; use Node.js UTF-8 writers or `[System.IO.UTF8Encoding]::new($false)`.

## 3. YugabyteDB & PostgreSQL Query Safety (ADLC-003)
Every SQL statement executed against YugabyteDB or PostgreSQL MUST use parameterized placeholders (`$1`, `$2`) and never interpolate raw user strings into query templates.

## 4. Real-Time Voice AI Life-Safety Escalation (ADLC-004)
Voice agents handling home-service or facility dispatch MUST evaluate deterministic life-safety rules (gas leaks, carbon monoxide, electrical fire) before LLM generation and immediately instruct callers to evacuate and dial emergency services.

## 5. Public Repository Zero-PII Hygiene (ADLC-005)
Before publishing any repository or benchmark artifact, automated scans MUST confirm zero personal names, personal email addresses, API keys, local OS account paths, or unredacted session tokens.
