export const encoder = new TextEncoder();
const csp = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self'", "connect-src 'self' https://cdn.tsetmc.com", "worker-src 'self'", "frame-src 'self'",
  "frame-ancestors 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
  "object-src 'none'"
].join('; ');

export function headers({ admin = false, portfolio = false } = {}) {
  const policy = admin
    ? csp.replace("frame-ancestors 'self'", "frame-ancestors 'none'").replace("frame-src 'self'", "frame-src 'none'")
    : portfolio ? csp.replace("connect-src 'self' https://cdn.tsetmc.com", "connect-src 'none'") : csp;
  return new Headers({
    'Content-Security-Policy': policy,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), publickey-credentials-get=(self), publickey-credentials-create=(self)',
    'Strict-Transport-Security': 'max-age=31536000',
    'Cache-Control': 'no-store'
  });
}

export function secured(response, options) {
  const upgraded = new Response(response.body, response);
  for (const [name, value] of headers(options)) upgraded.headers.set(name, value);
  return upgraded;
}

export function json(data, status = 200) {
  const resultHeaders = headers();
  resultHeaders.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers: resultHeaders });
}

export async function body(request) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') throw new Error('Expected JSON');
  const stream = request.body?.getReader();
  if (!stream) throw new Error('Body required');
  let size = 0;
  let text = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    size += value.byteLength;
    if (size > 1024) {
      await stream.cancel();
      throw new Error('Body too large');
    }
    text += decoder.decode(value, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}

export function sameOrigin(request) {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

export function longSecret(value) {
  return typeof value === 'string' && /^[a-fA-F0-9]{64}$/.test(value);
}
export function toHex(input) {
  return Array.from(new Uint8Array(input), byte => byte.toString(16).padStart(2, '0')).join('');
}
export async function digest(secret, data) {
  if (!longSecret(secret)) throw new Error('Missing activation secret');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(data)));
}
export function tokenMatches(expected, actual) {
  if (!longSecret(expected) || !longSecret(actual)) return false;
  const left = encoder.encode(expected), right = encoder.encode(actual);
  if (typeof crypto.subtle.timingSafeEqual === 'function') return crypto.subtle.timingSafeEqual(left, right);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}


const defaultFeed = 'https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&paperTypes%5B0%5D=1&showTraded=false&withBestLimits=false';

export function normalizeMarket(payload) {
  const market = Array.isArray(payload) ? payload : payload?.marketwatch ?? payload?.marketWatch;
  if (!Array.isArray(market)) throw new Error('Public market schema');
  return market.slice(0, 10000).flatMap(item => {
    const insCode = String(item?.insCode ?? '');
    const lVal18AFC = item?.lVal18AFC;
    const pClosing = Number(item?.pClosing ?? item?.pc);
    if (!/^\d{1,20}$/.test(insCode) || typeof lVal18AFC !== 'string' || !lVal18AFC || lVal18AFC.length > 100 ||
        !Number.isFinite(pClosing) || pClosing <= 0) return [];
    return [{
      insCode, lVal18AFC, pClosing,
      pDrCotVal: Number(item.pDrCotVal) || null,
      priceYesterday: Number(item.priceYesterday) || null,
      dEven: Number(item.dEven) || null
    }];
  });
}

export async function market(request, env, ctx) {
  if (request.method !== 'GET') return json({ error: 'method' }, 405);
  const target = new URL(env.PUBLIC_MARKET_URL || defaultFeed);
  if (target.protocol !== 'https:' || target.hostname !== 'cdn.tsetmc.com' || target.port ||
      !target.pathname.startsWith('/api/ClosingPrice/GetMarketWatch') || target.username || target.password) {
    return json({ error: 'unavailable' }, 503);
  }
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(new URL('/api/market', request.url));
  const cached = await cache?.match(cacheKey);
  if (cached) return cached;
  const upstream = await fetch(target, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000), redirect: 'error'
  });
  if (!upstream.ok) return json({ error: 'upstream' }, 502);
  const length = Number(upstream.headers.get('Content-Length'));
  if (length > 8 * 1024 * 1024) return json({ error: 'upstream' }, 502);
  const reader = upstream.body?.getReader();
  if (!reader) return json({ error: 'upstream' }, 502);
  const decoder = new TextDecoder();
  let total = 0, text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 8 * 1024 * 1024) {
      await reader.cancel();
      return json({ error: 'upstream' }, 502);
    }
    text += decoder.decode(value, { stream: true });
  }
  const items = normalizeMarket(JSON.parse(text + decoder.decode()));
  if (!items.length) return json({ error: 'upstream' }, 502);
  const result = json(items);
  result.headers.set('Cache-Control', 'public, max-age=60');
  if (cache) ctx.waitUntil(cache.put(cacheKey, result.clone()).catch(() => {}));
  return result;
}


export async function quote(request, send=fetch) {
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.search) return json({error:'invalid'},400);
  const path = url.pathname.slice('/api/quote/'.length);
  const search = /^Instrument\/GetInstrumentSearch\/([^/]+)$/.exec(path);
  if (search) {
    let name;
    try { name = decodeURIComponent(search[1]); } catch { return json({error:'symbol'},400); }
    if (!/^[\p{L}\p{N}‌ ]{1,60}$/u.test(name)) return json({error:'symbol'},400);
  } else if (!/^ClosingPrice\/GetClosingPriceInfo\/\d{1,20}$/.test(path)) {
    return json({error:'invalid'},400);
  }
  const response = await send('https://cdn.tsetmc.com/api/'+path,{
    headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)
  });
  if (!response.ok) return json({error:'upstream'},502);
  const data = await response.json();
  if (search && Array.isArray(data?.instrumentSearch)) {
    return json({instrumentSearch:data.instrumentSearch.slice(0,200).map(x=>({insCode:String(x.insCode),lVal18AFC:x.lVal18AFC}))});
  }
  const q = data?.closingPriceInfo;
  if (!search && q && String(q.insCode??path.split('/').pop())===path.split('/').pop()) {
    const {insCode,dEven,date,pClosing,pc,pDrCotVal,priceYesterday,pYesterday}=q;
    return json({closingPriceInfo:{insCode,dEven,date,pClosing,pc,pDrCotVal,priceYesterday,pYesterday}});
  }
  return json({error:'schema'},502);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/quote/')) return await quote(request);
      if (url.pathname === '/api/market') {
        if (url.search) return json({ error: 'query' }, 400);
        return await market(request, env, ctx);
      }
      if (url.pathname.startsWith('/api/')) return json({ error: 'not_found' }, 404);
      if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method' }, 405);
      const portfolio = url.pathname === '/portfolio.html';
      if (url.pathname === '/') url.pathname = '/index.html';
      const response = secured(await env.ASSETS.fetch(new Request(url, request)), { portfolio });
      if (url.pathname === '/manifest.webmanifest' || url.pathname === '/manifest.json') response.headers.set('Content-Type', 'application/manifest+json');
      if (url.pathname === '/sw.js') { response.headers.set('Content-Type', 'application/javascript'); response.headers.set('Service-Worker-Allowed', '/'); }
      return response;
    } catch {
      return json({ error: 'unavailable' }, 503);
    }
  }
};