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

function isAuthorized(request, env) {
  const expected = env.SYNC_SECRET;
  if (!expected || typeof expected !== 'string') return false;
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  return constantTimeEquals(token, expected);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse({ ok: true, hasKv: Boolean(env.SYNC_KV) });
    }

    if (url.pathname !== '/sync') {
      return jsonResponse({ error: 'Not found' }, 404);
    }

    if (!env.SYNC_KV) {
      return jsonResponse({ error: 'KV namespace SYNC_KV not bound' }, 500);
    }

    if (!isAuthorized(request, env)) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    if (request.method === 'GET') {
      const existing = await env.SYNC_KV.get(KV_KEY, 'json');
      return jsonResponse({ ok: true, data: existing || null });
    }

    if (request.method === 'PUT') {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: 'Invalid JSON body' }, 400);
      }

      if (!body || !body.state || !Array.isArray(body.state.templates)) {
        return jsonResponse({ error: 'Invalid BaseTreino state payload' }, 400);
      }

      const incomingUpdatedAt =
        typeof body.updatedAt === 'number' && Number.isFinite(body.updatedAt)
          ? body.updatedAt
          : Date.now();
      const force = body.force === true;

      const existing = await env.SYNC_KV.get(KV_KEY, 'json');
      if (
        !force &&
        existing &&
        typeof existing.updatedAt === 'number' &&
        existing.updatedAt > incomingUpdatedAt
      ) {
        return jsonResponse({ ok: true, conflict: true, data: existing });
      }

      const payload = {
        state: { ...body.state, updatedAt: incomingUpdatedAt },
        updatedAt: incomingUpdatedAt,
      };
      await env.SYNC_KV.put(KV_KEY, JSON.stringify(payload));
      return jsonResponse({ ok: true, conflict: false, data: payload });
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);
  },
};
