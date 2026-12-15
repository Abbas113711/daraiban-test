import * as push from "web-push";
import { createHash } from "node:crypto";
import { mkdir, writeFile, readdir, readFile, unlink } from "node:fs/promises";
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

export async function subscribe(req, res) {
  if (!enabled) return res.writeHead(503).end();
  if (req.method === "GET")
    return res.end(JSON.stringify({ key: VAPID_PUBLIC }));
  if (
    req.method !== "POST" ||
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
    await writeFile(join(dir, id), endpoint, { mode: 0o600 });
    res.writeHead(204).end();
  } catch {
    res.writeHead(400).end();
  }
}

let previous = new Set();
export async function notify(items) {
  if (!enabled) return;
  const risks = new Set(
    items.filter((x) => x.price <= x.stop).map((x) => x.symbol),
  );
  const fresh = [...risks].some((x) => !previous.has(x));
  previous = risks;
  if (!fresh) return;
  for (const name of await readdir(dir).catch(() => [])) {
    const path = join(dir, name);
    try {
      const endpoint = await readFile(path, "utf8");
      if (validEndpoint(endpoint))
        await push.sendNotification({ endpoint }, null, {
          TTL: 300,
          timeout: 5000,
        });
    } catch (e) {
      if ([404, 410].includes(e.statusCode)) await unlink(path).catch(() => {});
    }
  }
}
