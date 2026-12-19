import readline from 'node:readline';
import { MekoLiveClient, MekoContractMemoryAdapter } from './meko-client.mjs';
import { KestrelContextVault } from './guardrail-memory.mjs';

/**
 * Standards-compliant stdio MCP server exposing Kestrel Context Vault's governed tools
 * (`vault_promote_rule`, `vault_preflight_check`, `vault_verify_trace`, `vault_list_traces`)
 * backed by YugabyteDB Meko.
 */
const useLive = Boolean(process.env.MEKO_URL || process.env.MEKO_TOKEN);
const mekoClient = useLive ? new MekoLiveClient() : new MekoContractMemoryAdapter();
const vault = new KestrelContextVault({ mekoClient, datapackId: process.env.MEKO_DATAPACK_ID || '' });

const TOOLS = [
  {
    name: 'vault_promote_rule',
    description: 'Promote a verified architectural or security guardrail into the shared Meko Datapack so downstream coding agents enforce it automatically.',
    inputSchema: {
      type: 'object',
      required: ['ruleId', 'domain', 'ruleText', 'rationale'],
      properties: {
        agentId: { type: 'string' },
        ruleId: { type: 'string' },
        domain: { type: 'string' },
        severity: { type: 'string', enum: ['critical', 'high', 'medium'] },
        ruleText: { type: 'string' },
        rationale: { type: 'string' },
      },
    },
  },
  {
    name: 'vault_preflight_check',
    description: 'Query Meko shared memory before editing code, detect guardrail violations, and record a SHA-256 content-addressed decision trace artifact.',
    inputSchema: {
      type: 'object',
      required: ['taskDescription'],
      properties: {
        agentId: { type: 'string' },
        taskDescription: { type: 'string' },
        proposedDiff: { type: 'string' },
        limit: { type: 'number' },
      },
    },
  },
  {
    name: 'vault_verify_trace',
    description: 'Verify a recorded decision trace against its SHA-256 content-addressed artifact stored in Meko.',
    inputSchema: {
      type: 'object',
      required: ['traceId'],
      properties: { traceId: { type: 'string' } },
    },
  },
];

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }

  const { id, method, params = {} } = req;
  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'kestrel-context-vault', version: '1.0.0' },
        },
      });
      return;
    }

    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      let data;
      if (params.name === 'vault_promote_rule') {
        data = await vault.promoteGuardrail(params.arguments || {});
      } else if (params.name === 'vault_preflight_check') {
        data = await vault.preflightCheck(params.arguments || {});
      } else if (params.name === 'vault_verify_trace') {
        data = await vault.verifyTraceIntegrity(params.arguments?.traceId);
      } else {
        throw new Error(`Unknown tool: ${params.name}`);
      }
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        },
      });
      return;
    }

    if (id !== undefined) {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (id !== undefined) {
      send({ jsonrpc: '2.0', id, error: { code: -32000, message: err.message || 'Tool execution error' } });
    }
  }
});
