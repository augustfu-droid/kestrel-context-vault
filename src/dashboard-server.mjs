import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MekoLiveClient, MekoContractMemoryAdapter } from './meko-client.mjs';
import { KestrelContextVault } from './guardrail-memory.mjs';
import { runTokenEfficiencyBenchmark } from './token-benchmark.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

export function createVaultDashboardServer({ mekoClient = null } = {}) {
  const liveConfigured = Boolean(process.env.MEKO_URL || process.env.MEKO_TOKEN);
  const client = mekoClient || (liveConfigured ? new MekoLiveClient() : new MekoContractMemoryAdapter());
  const vault = new KestrelContextVault({ mekoClient: client, datapackId: process.env.MEKO_DATAPACK_ID || '' });

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);

      if (req.method === 'GET' && urlObj.pathname === '/healthz') {
        const mekoHealth = await client.healthz().catch((e) => ({ ok: false, error: e.message }));
        return sendJson(res, 200, { ok: true, mode: liveConfigured ? 'meko-live' : 'contract-adapter', mekoHealth });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/traces') {
        return sendJson(res, 200, { traces: vault.getTraces() });
      }

      if (req.method === 'GET' && urlObj.pathname === '/api/benchmark') {
        const report = await runTokenEfficiencyBenchmark(new MekoContractMemoryAdapter());
        return sendJson(res, 200, report);
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/promote') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const out = await vault.promoteGuardrail(body);
        return sendJson(res, 200, out);
      }

      if (req.method === 'POST' && urlObj.pathname === '/api/preflight') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const out = await vault.preflightCheck(body);
        return sendJson(res, 200, out);
      }

      if (req.method === 'GET' && urlObj.pathname.startsWith('/api/verify/')) {
        const traceId = decodeURIComponent(urlObj.pathname.slice('/api/verify/'.length));
        const out = await vault.verifyTraceIntegrity(traceId);
        return sendJson(res, 200, out);
      }

      if (req.method === 'GET' && (urlObj.pathname === '/' || urlObj.pathname === '/index.html')) {
        const html = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, 500, { error: err.message || 'Internal error' });
    }
  });

  return { server, vault, client };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 7878);
  const { server } = createVaultDashboardServer();
  server.listen(port, '127.0.0.1', () => {
    console.log(`Kestrel Context Vault Dashboard listening on http://127.0.0.1:${port}`);
  });
}
