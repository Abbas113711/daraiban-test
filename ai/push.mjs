import * as push from "web-push";
import { createHash } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";

const { VAPID_PUBLIC, VAPID_PRIVATE, VAPID_CONTACT, APP_ORIGIN, MARKET_DIR } =
  process.env;
const enabled =
  VAPID_PUBLIC && VAPID_PRIVATE && VAPID_CONTACT && APP_ORIGIN && MARKET_DIR;
const dir = enabled && join(MARKET_DIR, "subscriptions");
if (enabled) push.setVapidDetails(VAPID_CONTACT, VAPID_PUBLIC, VAPID_PRIVATE);

export function validEndpoint(endpoint) {
  const url = new URL(endpoint);
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    [
      "fcm.googleapis.com",
      "updates.push.services.mozilla.com",
      "web.push.apple.com",
    ].includes(url.hostname)
  );
}

export async function subscribe(req, res, send = push.sendNotification) {
  if (!enabled) return res.writeHead(503).end();
  if (req.method === "GET")
    return res.end(JSON.stringify({ key: VAPID_PUBLIC }));
  if (
    !["POST", "DELETE"].includes(req.method) ||
    req.headers.origin !== APP_ORIGIN ||
    req.headers["content-type"] !== "application/json"
  )
    return res.writeHead(403).end();
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) return res.writeHead(413).end();
    }
    const { endpoint } = JSON.parse(body);
    if (!validEndpoint(endpoint)) throw Error();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const id = createHash("sha256").update(endpoint).digest("hex");
    const file = join(dir, id);
    if (req.method === "DELETE") {
      await unlink(file).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
    } else {
      // Only a user-requested connectivity test. No market broadcast route.
      try {
        await send({ endpoint }, null, { TTL: 60, timeout: 5000 });
      } catch {
        return res.writeHead(502).end();
      }
      await writeFile(file, endpoint, { mode: 0o600 });
    }
    res.writeHead(204).end();
  } catch {
    res.writeHead(400).end();
  }
}
