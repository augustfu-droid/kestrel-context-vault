import crypto from 'node:crypto';

/**
 * Kestrel Context Vault — Cross-Agent ADLC Governance & Tamper-Evident Decision Trace Engine.
 *
 * Bridges independent coding agents (Security Reviewer -> Feature Coder -> Release Auditor)
 * through YugabyteDB Meko Datapacks across all 5 Meko primitives:
 * Datapacks, Collective Promoted Memory, Knowledge Base, Conversation Decision Traces, and SHA-256 Artifacts.
 */
export class KestrelContextVault {
  constructor({ mekoClient, datapackId = '' }) {
    this.meko = mekoClient;
    this.datapackId = datapackId;
    this.traces = [];
  }

  /**
   * Ingest an engineering runbook markdown file into Meko's Knowledge Base.
   */
  async ingestRunbook({ filePath, conversationId, agentId = 'agent-security-reviewer' }) {
    return this.meko.uploadKnowledgeFile({
      filePath,
      conversationId,
      agentId,
      datapackId: this.datapackId,
    });
  }

  /**
   * Agent A (Security Reviewer) adds a verified guardrail AND optionally promotes it
   * into Meko's shared Collective Memory (`memory_promote`) for cross-agent enforcement.
   */
  async promoteGuardrail({
    agentId = 'agent-security-reviewer',
    ruleId,
    domain,
    severity = 'critical',
    ruleText,
    rationale,
    conversationId = '',
    promoteToCollective = true,
  }) {
    const convId = conversationId || `adlc_rule_${ruleId.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    const payload = `[RULE:${ruleId}] (${severity.toUpperCase()} | ${domain}) ${ruleText} Rationale: ${rationale}`;
    const res = await this.meko.addMemory({
      text: payload,
      agentId,
      datapackId: this.datapackId,
      conversationId: convId,
      metadata: {
        kind: 'adlc_guardrail',
        rule_id: ruleId,
        domain,
        severity,
        promoted_by: agentId,
      },
    });

    const createdIds = (res?.results || []).map((r) => r.id).filter(Boolean);
    let promotionResult = null;
    if (promoteToCollective && createdIds.length > 0 && typeof this.meko.promoteMemories === 'function') {
      promotionResult = await this.meko.promoteMemories({
        memoryIds: createdIds,
        conversationId: convId,
        agentId,
        datapackId: this.datapackId,
      });
    }

    return {
      ruleId,
      agentId,
      domain,
      severity,
      memoryIds: createdIds,
      mekoResponse: res,
      promotionResult,
    };
  }

  /**
   * Agent B (Feature Coder in a completely fresh session/IDE) runs a preflight check
   * against Meko before modifying code, retrieving ONLY targeted guardrails & runbook chunks
   * instead of raw history, then stores a SHA-256 content-addressed decision trace artifact.
   */
  async preflightCheck({ agentId = 'agent-feature-coder', taskDescription, proposedDiff = '', limit = 5, conversationId = '' }) {
    const started = Date.now();
    const convId = conversationId || `preflight_${crypto.randomBytes(4).toString('hex')}`;
    const searchRes = await this.meko.searchContext({
      query: `${taskDescription} ${proposedDiff}`.trim(),
      agentId,
      conversationId: convId,
      datapackId: this.datapackId,
      limit,
    });

    const memories = searchRes?.results?.memory || [];
    const kbHits = searchRes?.results?.knowledge_base || [];
    const violations = [];

    const combinedGuardrails = [
      ...memories.map((m) => m.memory || m.data || ''),
      ...kbHits.map((k) => k.chunk_text || ''),
    ].join('\n');
    const diffLower = String(proposedDiff).toLowerCase();

    if (/api\.asapp\s*\(/i.test(proposedDiff) && /asuser|authorization|forge/i.test(combinedGuardrails)) {
      violations.push({
        rule: 'FORGE_USER_AUTH_GUARD',
        message: 'Proposed diff calls api.asApp() in a user-facing resolver. Meko guardrail requires api.asUser() with explicit permission checks.',
      });
    }
    if (/set-content.*-encoding\s+utf8/i.test(diffLower) && /bom|utf-8/i.test(combinedGuardrails)) {
      violations.push({
        rule: 'NO_UTF8_BOM_GUARD',
        message: 'Proposed PowerShell 5.1 Set-Content -Encoding utf8 writes a UTF-8 BOM. Meko guardrail requires BOM-free UTF-8 writer.',
      });
    }
    if (/select\s+.*from.*\$\{[^}]+\}/i.test(diffLower) && /parameterized|sql\s+injection/i.test(combinedGuardrails)) {
      violations.push({
        rule: 'SQL_PARAM_GUARD',
        message: 'Proposed SQL string interpolation violates Meko parameterized-query guardrail.',
      });
    }

    const decisionStatus = violations.length > 0 ? 'BLOCKED_BY_MEKO_GUARDRAIL' : 'APPROVED_WITH_CONTEXT';
    const tracePayload = {
      traceId: `TRC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      timestamp: new Date().toISOString(),
      agentId,
      conversationId: convId,
      taskDescription,
      promptHash: crypto.createHash('sha256').update(`${taskDescription}\n${proposedDiff}`).digest('hex'),
      retrievedMemoryIds: memories.map((m) => m.id).filter(Boolean),
      retrievedMemoryCount: memories.length,
      retrievedKbCount: kbHits.length,
      violations,
      decisionStatus,
      latencyMs: Date.now() - started,
      tokenSavings: searchRes?.token_savings || null,
    };

    const artifact = await this.meko.putArtifact({
      filename: `${tracePayload.traceId}.decision-trace.json`,
      content: JSON.stringify(tracePayload, null, 2),
      contentType: 'application/json',
      datapackId: this.datapackId,
      conversationId: convId,
      agentId,
    });

    const record = {
      ...tracePayload,
      artifactId: artifact?.artifact_id || null,
      artifactSha256: artifact?.content_hash || crypto.createHash('sha256').update(JSON.stringify(tracePayload)).digest('hex'),
    };
    this.traces.unshift(record);
    return record;
  }

  /**
   * Full Meko-native attributed session turn following Meko's documented turn attribution order:
   * conversation_create -> memory_add / preflightCheck -> conversation_add_message (with plan & reasoning).
   */
  async runAuditedSessionTurn({ title = 'ADLC Guardrail Preflight Turn', agentId = 'agent-feature-coder', taskDescription, proposedDiff = '', ruleToPromote = null }) {
    const conv = await this.meko.createConversation({ title, agentId, datapackId: this.datapackId });
    const convId = conv?.conversation_id || conv?.id;

    let promoted = null;
    if (ruleToPromote) {
      promoted = await this.promoteGuardrail({ ...ruleToPromote, conversationId: convId });
    }

    const trace = await this.preflightCheck({
      agentId,
      taskDescription,
      proposedDiff,
      conversationId: convId,
    });

    const turnReceipt = await this.meko.addConversationMessage({
      conversationId: convId,
      agentId,
      datapackId: this.datapackId,
      input: `Task: ${taskDescription}\nDiff: ${proposedDiff}`,
      output: `${trace.decisionStatus} (trace=${trace.traceId}, sha256=${trace.artifactSha256})`,
      plan: '1. Retrieve Meko guardrails & KB runbook 2. Evaluate diff deterministically 3. Persist SHA-256 trace artifact',
      reasoning: trace.violations.length
        ? `Blocked unsafe diff due to: ${trace.violations.map((v) => v.rule).join(', ')}`
        : 'All retrieved Meko guardrails satisfied.',
      metadata: {
        trace_id: trace.traceId,
        artifact_sha256: trace.artifactSha256,
        decision_status: trace.decisionStatus,
      },
    });

    return { conversationId: convId, promoted, trace, turnReceipt };
  }

  /**
   * Verify a recorded decision trace against its content-addressed SHA-256 Meko artifact.
   */
  async verifyTraceIntegrity(traceId) {
    const local = this.traces.find((t) => t.traceId === traceId);
    if (!local) return { verified: false, reason: 'TRACE_NOT_FOUND' };
    if (!local.artifactId && !local.artifactSha256) return { verified: false, reason: 'NO_ARTIFACT_ID' };

    const remote = await this.meko.getArtifact({
      contentHash: local.artifactSha256,
      artifactId: local.artifactId,
      datapackId: this.datapackId,
      conversationId: local.conversationId || `trace_${traceId.toLowerCase()}`,
    });
    if (remote?.error || !remote?.content_base64) {
      return { verified: false, reason: remote?.error || 'ARTIFACT_MISSING' };
    }
    const rawBuf = Buffer.from(remote.content_base64, 'base64');
    const actualSha256 = crypto.createHash('sha256').update(rawBuf).digest('hex');
    const verified = actualSha256 === local.artifactSha256;
    return {
      verified,
      traceId,
      artifactId: local.artifactId,
      expectedSha256: local.artifactSha256,
      actualSha256,
    };
  }

  getTraces() {
    return this.traces;
  }
}
