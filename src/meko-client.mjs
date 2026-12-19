import crypto from 'node:crypto';
import fs from 'node:fs/promises';

/**
 * Live Meko client speaking directly to Meko's native Streamable HTTP MCP endpoint
 * (`/mcp`) and REST API (`/api/v1/*`) on port 7777 (or MEKO_URL).
 *
 * Exercises all core Meko primitives:
 *  1. Datapacks (`datapack_describe`, `datapack_metrics`)
 *  2. Memories & Shared Collective Memory (`memory_add`, `memory_promote`, `context_search`)
 *  3. Knowledge Base (`knowledgebase_upload_file`, `knowledgebase_search`)
 *  4. Conversations & Native Decision Traces (`conversation_create`, `conversation_add_message`)
 *  5. Content-Addressed SHA-256 Artifacts (`artifact_put`, `artifact_get`)
 */
export class MekoLiveClient {
  constructor({ baseUrl = process.env.MEKO_URL || 'http://127.0.0.1:7777', token = process.env.MEKO_TOKEN || '' } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = token;
    this.rpcId = 1;
  }

  headers(extra = {}) {
    const h = { ...extra };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    return h;
  }

  async healthz() {
    const res = await fetch(`${this.baseUrl}/healthz`, { signal: AbortSignal.timeout(4000) });
    return { ok: res.ok, status: res.status, body: await res.text() };
  }

  async mcpCall(toolName, args = {}) {
    const payload = {
      jsonrpc: '2.0',
      id: this.rpcId++,
      method: 'tools/call',
      params: { name: toolName, arguments: args },
    };
    const res = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers: this.headers({
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      }),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      throw new Error(`Meko MCP HTTP ${res.status}: ${await res.text()}`);
    }
    const json = await res.json();
    if (json.error) {
      throw new Error(`Meko MCP RPC error ${json.error.code}: ${json.error.message}`);
    }
    const text = json.result?.content?.[0]?.text;
    if (typeof text === 'string') {
      try {
        return JSON.parse(text);
      } catch {
        return { raw: text };
      }
    }
    return json.result;
  }

  async listTools() {
    const res = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers: this.headers({
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      }),
      body: JSON.stringify({ jsonrpc: '2.0', id: this.rpcId++, method: 'tools/list', params: {} }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Meko tools/list HTTP ${res.status}`);
    const json = await res.json();
    return json.result?.tools || [];
  }

  async describeDatapack({ datapackId = '', conversationId = '', includeStatus = true } = {}) {
    const args = {
      include_status: includeStatus,
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
    };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('datapack_describe', args);
  }

  async createConversation({ title = 'Kestrel ADLC Session', agentId = 'kestrel-reviewer', datapackId = '', metadata = {} } = {}) {
    const args = { title, agent_id: agentId, metadata };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('conversation_create', args);
  }

  async addConversationMessage({ conversationId, input, output, plan = '', reasoning = '', agentId = 'kestrel-coder', datapackId = '', metadata = {} }) {
    const args = {
      conversation_id: conversationId,
      input,
      output,
      agent_id: agentId,
      metadata,
    };
    if (plan) args.plan = plan;
    if (reasoning) args.reasoning = reasoning;
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('conversation_add_message', args);
  }

  async addMemory({ text, agentId = 'kestrel-reviewer', conversationId, datapackId = '', metadata = {} }) {
    const args = {
      text,
      messages: [{ role: 'user', content: text }],
      agent_id: agentId,
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
      metadata,
    };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('memory_add', args);
  }

  async promoteMemories({ memoryIds, conversationId, agentId = 'kestrel-reviewer', datapackId = '' }) {
    const args = {
      memory_ids: memoryIds,
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
      agent_id: agentId,
    };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('memory_promote', args);
  }

  async searchContext({ query, agentId = 'kestrel-coder', conversationId = '', datapackId = '', limit = 5 }) {
    const args = {
      query,
      agent_id: agentId,
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
      limit,
    };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('context_search', args);
  }

  async uploadKnowledgeFile({ filePath, conversationId, agentId = 'kestrel-reviewer', datapackId = '' }) {
    const args = {
      path: filePath,
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
      agent_id: agentId,
    };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('knowledgebase_upload_file', args);
  }

  async searchKnowledgeBase({ query, datapackId, conversationId, agentId = 'kestrel-coder', limit = 5 }) {
    const args = {
      query,
      datapack_id: datapackId,
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
      agent_id: agentId,
      limit,
    };
    return this.mcpCall('knowledgebase_search', args);
  }

  async putArtifact({ filename, content, contentType = 'application/json', datapackId = '', conversationId, agentId = 'kestrel-auditor' }) {
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const args = {
      filename,
      content_type: contentType,
      content_base64: buf.toString('base64'),
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
      agent_id: agentId,
    };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('artifact_put', args);
  }

  async getArtifact({ contentHash, artifactId, datapackId = '', conversationId, agentId = 'kestrel-auditor' }) {
    const args = {
      content_hash: contentHash || artifactId,
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
      agent_id: agentId,
    };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('artifact_get', args);
  }

  async getDatapackMetrics({ datapackId = '', conversationId = '', days = 90 } = {}) {
    const args = {
      days,
      conversation_id: conversationId || `conv_${crypto.randomBytes(6).toString('hex')}`,
    };
    if (datapackId) args.datapack_id = datapackId;
    return this.mcpCall('datapack_metrics', args);
  }
}

/**
 * Deterministic in-memory Meko contract adapter ONLY for offline unit tests.
 * Mirrors Meko's exact reply shapes across all 5 primitives.
 */
export class MekoContractMemoryAdapter {
  constructor() {
    this.datapackId = 'local-contract-datapack';
    this.memories = [];
    this.promotedIds = new Set();
    this.kbChunks = [];
    this.conversations = new Map();
    this.artifacts = new Map();
    this.searches = 0;
    this.tokensSent = 0;
    this.tokensSaved = 0;
  }

  async healthz() {
    return { ok: true, status: 200, body: 'ok (contract-adapter)' };
  }

  async describeDatapack() {
    return {
      id: this.datapackId,
      name: 'kestrel-adlc-vault',
      memory_count: this.memories.length,
      collective_memory_count: this.promotedIds.size,
      knowledge_chunk_count: this.kbChunks.length,
      conversation_count: this.conversations.size,
    };
  }

  async createConversation({ title = 'Kestrel ADLC Session', agentId = 'kestrel-reviewer' } = {}) {
    const id = crypto.randomUUID();
    const conv = { id, title, agent_id: agentId, turns: [], created_at: new Date().toISOString() };
    this.conversations.set(id, conv);
    return { conversation_id: id, id, title };
  }

  async addConversationMessage({ conversationId, input, output, plan = '', reasoning = '', agentId = 'kestrel-coder' }) {
    const conv = this.conversations.get(conversationId) || { id: conversationId, turns: [] };
    const turn = { input, output, plan, reasoning, agent_id: agentId, ts: new Date().toISOString() };
    conv.turns.push(turn);
    this.conversations.set(conversationId, conv);
    return { conversation_id: conversationId, message_count: conv.turns.length, status: 'recorded' };
  }

  async addMemory({ text, agentId = 'kestrel-reviewer', conversationId = 'conv_default', metadata = {} }) {
    const id = crypto.randomUUID();
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    const row = {
      id,
      memory: text,
      hash,
      agent_id: agentId,
      conversation_id: conversationId,
      metadata,
      promoted: false,
      created_at: new Date().toISOString(),
    };
    this.memories.push(row);
    return { results: [{ id, memory: text, event: 'ADD', actor_id: agentId, role: 'user' }] };
  }

  async promoteMemories({ memoryIds = [] }) {
    const promoted = [];
    for (const id of memoryIds) {
      const m = this.memories.find((x) => x.id === id);
      if (m) {
        m.promoted = true;
        this.promotedIds.add(id);
        promoted.push(id);
      }
    }
    return { promoted_ids: promoted, count: promoted.length };
  }

  async uploadKnowledgeFile({ filePath }) {
    const raw = await fs.readFile(filePath, 'utf8');
    const sections = raw.split(/\n(?=##\s)/).map((s) => s.trim()).filter(Boolean);
    const docId = crypto.randomUUID();
    for (const sec of sections) {
      this.kbChunks.push({ id: crypto.randomUUID(), document_id: docId, chunk_text: sec, metadata_filters: { source: 'file', path: filePath } });
    }
    return { datapack_id: this.datapackId, document_id: docId, status: 'indexed', chunks: sections.length };
  }

  async searchKnowledgeBase({ query, limit = 5 }) {
    const qTokens = String(query).toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    const hits = this.kbChunks
      .map((c) => {
        const lower = c.chunk_text.toLowerCase();
        const score = qTokens.length ? qTokens.filter((t) => lower.includes(t)).length / qTokens.length : 0.25;
        return { ...c, rerank_score: Number(score.toFixed(3)) };
      })
      .filter((c) => c.rerank_score >= 0.2)
      .sort((a, b) => b.rerank_score - a.rerank_score)
      .slice(0, limit);
    return { results: hits, count: hits.length };
  }

  async searchContext({ query, limit = 5 }) {
    this.searches += 1;
    const qTokens = String(query).toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    const scored = this.memories.map((m) => {
      const mLower = m.memory.toLowerCase();
      const hits = qTokens.filter((t) => mLower.includes(t)).length;
      const score = qTokens.length ? Math.min(0.99, Number((hits / qTokens.length).toFixed(3))) : 0.25;
      return { ...m, score };
    });
    const matched = scored
      .filter((m) => m.score >= 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    const kbRes = await this.searchKnowledgeBase({ query, limit });
    const totalCorpusTokens = Math.ceil(this.memories.reduce((acc, m) => acc + m.memory.length, 0) / 4);
    const sentTokens = Math.ceil(matched.reduce((acc, m) => acc + m.memory.length, 0) / 4);
    const savedTokens = Math.max(0, totalCorpusTokens - sentTokens);
    this.tokensSent += sentTokens;
    this.tokensSaved += savedTokens;

    return {
      results: {
        knowledge_base: kbRes.results,
        memory: matched,
        conversation: { hits: [], thread: [] },
      },
      token_savings: {
        corpus_tokens: totalCorpusTokens,
        returned_tokens: sentTokens,
        saved_tokens: savedTokens,
        saved_pct: totalCorpusTokens > 0 ? Number(((savedTokens / totalCorpusTokens) * 100).toFixed(1)) : 0,
      },
    };
  }

  async putArtifact({ filename, content, contentType = 'application/json' }) {
    const buf = Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8');
    const content_hash = crypto.createHash('sha256').update(buf).digest('hex');
    const artifact_id = `art_${content_hash.slice(0, 12)}`;
    const rec = {
      artifact_id,
      content_hash,
      filename,
      content_type: contentType,
      size_bytes: buf.length,
      stored_in: 'db',
      content_base64: buf.toString('base64'),
      created_at: new Date().toISOString(),
    };
    this.artifacts.set(artifact_id, rec);
    const { content_base64: _, ...summary } = rec;
    return summary;
  }

  async getArtifact({ contentHash, artifactId }) {
    const key = contentHash || artifactId;
    const rec = this.artifacts.get(key) || [...this.artifacts.values()].find((a) => a.content_hash === key);
    if (!rec) return { error: 'ARTIFACT_NOT_FOUND', detail: key };
    return rec;
  }

  async getDatapackMetrics() {
    const total = this.tokensSent + this.tokensSaved;
    return {
      datapack_id: this.datapackId,
      datapack_name: 'kestrel-adlc-vault',
      searches: this.searches,
      context_size: {
        memories: this.memories.length,
        collective_memories: this.promotedIds.size,
        knowledge_chunks: this.kbChunks.length,
        artifacts: this.artifacts.size,
      },
      context_efficiency: {
        tokens_sent: this.tokensSent,
        tokens_saved: this.tokensSaved,
        saved_pct: total > 0 ? Number(((this.tokensSaved / total) * 100).toFixed(1)) : 0,
      },
    };
  }
}
