// No brokerage, portfolio storage, prediction or broadcast endpoint.
const headers = { "Cache-Control": "no-store" };
const json = (data, status = 200) => Response.json(data, { status, headers });
const encode = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
const utf8 = (s) => new TextEncoder().encode(s);
const part = (value) => encode(utf8(JSON.stringify(value)));

export async function testPush(endpoint, key, contact, send = fetch) {
  const url = new URL(endpoint);
  if (
    ![
      "fcm.googleapis.com",
      "updates.push.services.mozilla.com",
      "web.push.apple.com",
    ].includes(url.hostname) ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname.length < 2
  )
    throw Error("Unexpected push provider");
  const jwt =
    part({ typ: "JWT", alg: "ES256" }) +
    "." +
    part({
      aud: url.origin,
      exp: Math.floor(Date.now() / 1000) + 600,
      sub: contact,
    });
  const signingKey = await crypto.subtle.importKey(
    "jwk",
    key,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    utf8(jwt),
  );
  const response = await send(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: {
      TTL: "60",
      Authorization:
        "vapid t=" + jwt + "." + encode(signature) + ", k=" + publicKey(key),
    },
  });
  return response.ok;
}
function publicKey({ x, y }) {
  const bytes = (s) =>
    Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
      c.charCodeAt(0),
    );
  return encode([4, ...bytes(x), ...bytes(y)]);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      if (url.pathname === "/") url.pathname = "/index.html";
      return env.ASSETS.fetch(new Request(url, request));
    }
    const ready = !!(env.VAPID_JWK && env.VAPID_CONTACT && env.PUSH_LIMIT);
    if (url.pathname === "/api/v26/health")
      return json({
        operational: false,
        fresh: false,
        feedConfigured: false,
        pushConfigured: ready,
      });
    if (url.pathname === "/api/v26")
      return json({ items: [], status: "unavailable" });
    if (url.pathname !== "/api/v26/push") return json({}, 404);
    if (!ready) return json({}, 503);
    try {
      const key = JSON.parse(env.VAPID_JWK);
      if (request.method === "GET") return json({ key: publicKey(key) });
      if (
        request.headers.get("Origin") !== url.origin ||
        request.headers.get("Content-Type") !== "application/json"
      )
        return json({}, 403);
      if (request.method === "DELETE")
        return new Response(null, { status: 204 });
      if (request.method !== "POST") return json({}, 405);
      const size = Number(request.headers.get("Content-Length"));
      if (!size || size > 4096) return json({}, 413);
      const limit = await env.PUSH_LIMIT.limit({
        key: request.headers.get("CF-Connecting-IP") || "unknown",
      });
      if (!limit.success) return json({}, 429);
      const { endpoint } = await request.json();
      ctx.waitUntil(
        (async () => {
          await new Promise((resolve) => setTimeout(resolve, 12000));
          try {
            if (!(await testPush(endpoint, key, env.VAPID_CONTACT)))
              console.warn("Test push declined");
          } catch {
            console.warn("Test push failed");
          }
        })(),
      );
      return json({ queued: true }, 202);
    } catch {
      return json({}, 400);
    }
  },
};
