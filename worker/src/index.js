import { DurableObject } from 'cloudflare:workers';

const KV_KEY = 'basetreino:state';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function constantTimeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

function isAuthorizedHeader(request, env) {
  const expected = env.SYNC_SECRET;
  if (!expected || typeof expected !== 'string') return false;
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  return constantTimeEquals(auth.slice(7).trim(), expected);
}

function isAuthorizedQuery(url, env) {
  const expected = env.SYNC_SECRET;
  if (!expected || typeof expected !== 'string') return false;
  const token = (url.searchParams.get('token') || '').trim();
  return constantTimeEquals(token, expected);
}

export class SyncHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS sync_store (
          id TEXT PRIMARY KEY,
          payload TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
    });
  }

  async readRecord() {
    const rows = this.ctx.storage.sql
      .exec('SELECT payload FROM sync_store WHERE id = ?', 'main')
      .toArray();

    if (rows.length > 0) {
      try {
        return JSON.parse(String(rows[0].payload));
      } catch {
        return null;
      }
    }

    // Migrate once from existing SYNC_KV if present
    if (this.env.SYNC_KV) {
      const legacy = await this.env.SYNC_KV.get(KV_KEY, 'json');
      if (legacy && legacy.state) {
        const migrated = {
          state: legacy.state,
          draft: legacy.draft ?? null,
          updatedAt:
            typeof legacy.updatedAt === 'number' ? legacy.updatedAt : Date.now(),
        };
        this.ctx.storage.sql.exec(
          'INSERT OR REPLACE INTO sync_store (id, payload, updated_at) VALUES (?, ?, ?)',
          'main',
          JSON.stringify(migrated),
          migrated.updatedAt
        );
        return migrated;
      }
    }

    return null;
  }

  broadcast(messageObj, excludeWs = null) {
    const serialized = JSON.stringify(messageObj);
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      try {
        ws.send(serialized);
      } catch {
        try {
          ws.close(1011, 'Send failed');
        } catch {
          // ignore closed socket
        }
      }
    }
  }

  async writeRecord(body, force = false, excludeWs = null) {
    if (!body || !body.state || !Array.isArray(body.state.templates)) {
      return { error: 'Invalid BaseTreino payload' };
    }

    const incomingUpdatedAt =
      typeof body.updatedAt === 'number' && Number.isFinite(body.updatedAt)
        ? body.updatedAt
        : Date.now();

    const existing = await this.readRecord();
    if (
      !force &&
      existing &&
      typeof existing.updatedAt === 'number' &&
      existing.updatedAt > incomingUpdatedAt
    ) {
      return { conflict: true, data: existing };
    }

    const payload = {
      state: { ...body.state, updatedAt: incomingUpdatedAt },
      draft: body.draft ?? null,
      updatedAt: incomingUpdatedAt,
    };

    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO sync_store (id, payload, updated_at) VALUES (?, ?, ?)',
      'main',
      JSON.stringify(payload),
      incomingUpdatedAt
    );

    this.broadcast({ type: 'sync', data: payload }, excludeWs);
    return { conflict: false, data: payload };
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return jsonResponse({ error: 'Expected WebSocket upgrade' }, 426);
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);

      const current = await this.readRecord();
      if (current) {
        try {
          server.send(JSON.stringify({ type: 'sync', data: current }));
        } catch {
          // ignore initial send failure
        }
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    if (request.method === 'GET') {
      const existing = await this.readRecord();
      return jsonResponse({ ok: true, data: existing });
    }

    if (request.method === 'PUT') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }
      const result = await this.writeRecord(body, body?.force === true, null);
      if (result.error) return jsonResponse({ error: result.error }, 400);
      return jsonResponse({ ok: true, conflict: result.conflict, data: result.data });
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string') return;
    if (raw === 'ping') {
      try {
        ws.send('pong');
      } catch {
        // ignore
      }
      return;
    }

    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg?.type === 'push' && msg.payload) {
      const res = await this.writeRecord(msg.payload, msg.force === true, ws);
      if (res.conflict && res.data) {
        try {
          ws.send(JSON.stringify({ type: 'sync', data: res.data }));
        } catch {
          // ignore
        }
      }
    }
  }

  webSocketClose() {}
  webSocketError() {}
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse({
        ok: true,
        hasKv: Boolean(env.SYNC_KV),
        hasHub: Boolean(env.SYNC_HUB),
        realtime: true,
      });
    }

    if (url.pathname === '/ws') {
      if (!isAuthorizedQuery(url, env)) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }
      const stub = env.SYNC_HUB.get(env.SYNC_HUB.idFromName('global'));
      return stub.fetch(request);
    }

    if (url.pathname === '/sync') {
      if (!isAuthorizedHeader(request, env)) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }
      const stub = env.SYNC_HUB.get(env.SYNC_HUB.idFromName('global'));
      return stub.fetch(request);
    }

    return jsonResponse({ error: 'Not found' }, 404);
  },
};
