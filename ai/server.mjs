import {assets as publicFiles} from "../edge/files.mjs";
import {market,headers,quote} from "../edge/market.mjs";
import { fetchHistory, reconcile, checkQuote } from "./tsetmc.mjs";
import { subscribe } from "./push.mjs";
import { createServer } from "node:http";
import { readFile, appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { research, insight, horizons } from "./engine.mjs";

const dir = process.env.MARKET_DIR;
const read = async (name) =>
  JSON.parse(await readFile(join(dir, name + ".json"), "utf8"));
const day = (time) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran" }).format(time);
const cache = new Map();
let snapshot = null,
  busy = false;

async function journal(code, feed, daily) {
  const file = join(dir, "journal", code + ".jsonl");
  const lines = await readFile(file, "utf8").catch((e) => {
    if (e.code !== "ENOENT") throw e;
    return "";
  });
  const records = lines
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((s) => JSON.parse(s));
  const done = new Set(records.map((x) => x.key));
  const add = async (item) => {
    if (!done.has(item.key))
      await appendFile(file, JSON.stringify(item) + "\n", { mode: 0o600 });
  };
  for (const r of records.filter((x) => x.results)) {
    const i = feed.rows.findIndex((x) => x.date === r.date);
    if (i < 0) continue;
    for (const { horizon, frequency } of r.results) {
      if (!frequency || !horizons.includes(horizon) || !feed.rows[i + horizon])
        continue;
      const ret = feed.rows[i + horizon].close / feed.rows[i].close - 1;
      const actual = ret >= 0.03 ? "up" : ret <= -0.03 ? "down" : "neutral";
      const brier = Object.entries(frequency).reduce(
        (s, [k, v]) => s + (v - Number(k === actual)) ** 2,
        0,
      );
      await add({ key: r.date + "/" + horizon, actual, brier });
    }
  }
  await add({
    key: daily.date,
    date: daily.date,
    results: daily.results,
    recorded: new Date(),
  });
}

async function scan() {
  if (busy || !dir) return;
  busy = true;
  try {
    const now = Date.now(),
      today = day(now);
    const session = (await read("sessions"))[today];
    if (
      !session ||
      !(Date.parse(session.open) <= now && now < Date.parse(session.close)) ||
      day(Date.parse(session.open)) !== today ||
      day(Date.parse(session.close)) !== today ||
      !(session.previous < today)
    )
      return;
    const market = await read("market");
    const at = Date.parse(market.at);
    if (
      market.source !== "TSETMC" ||
      !(at >= Date.parse(session.open) && at <= now && now - at < 300000)
    )
      return;
    const items = [],
      seen = new Set();
    await mkdir(join(dir, "journal"), { recursive: true });
    for (const q of market.quotes) {
      if (
        typeof q.code !== "string" ||
        !/^\d{10,20}$/.test(q.code) ||
        !q.symbol ||
        seen.has(q.code)
      )
        throw Error("Invalid universe");
      seen.add(q.code);
      try {
        let entry = cache.get(q.code);
        if (!entry || entry.daily.date !== session.previous) {
          const feed = await read(q.code);
          if (feed.code !== q.code || feed.symbol !== q.symbol)
            throw Error("Identity mismatch");
          if (process.env.CHECK_TSETMC === "1")
            reconcile(feed.rows, await fetchHistory(q.code));
          const daily = research(feed, session.previous);
          await journal(q.code, feed, daily);
          entry = { daily, symbol: feed.symbol };
          cache.set(q.code, entry);
        }
        if (entry.symbol !== q.symbol) continue;
        if (process.env.CHECK_QUOTES === "1") await checkQuote(q, today);
        items.push({ symbol: q.symbol, ...insight(entry.daily, q) });
      } catch (e) {
        console.warn(q.code, e.message);
      }
    }
    snapshot = {
      at,
      expires: Math.min(at + 300000, Date.parse(session.close)),
      items,
      total: market.quotes.length,
    };
  } catch (e) {
    console.error(e.message);
  } finally {
    busy = false;
  }
}
void scan();
setInterval(scan, 300000);
const types={html:"text/html; charset=utf-8",js:"text/javascript",css:"text/css",png:"image/png",json:"application/json",webmanifest:"application/manifest+json"};
const assets = new Map(publicFiles.map(file=>[file,types[file.split(".").pop()]]));
createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  if((req.url==="/api/market" || req.url.startsWith("/api/quote/")) && req.method==="GET"){
    res.setHeader("Content-Type","application/json");
    res.setHeader("Cache-Control","no-store");
    try {
      const request=new Request("http://localhost"+req.url);
      const data=req.url==="/api/market"?await market(request,{}, {}):await quote(request);
      return res.writeHead(data.status).end(await data.text());
    } catch { return res.writeHead(502).end('{"error":"upstream"}'); }
  }
  const asset = path === "/" ? "index.html" : path.slice(1);
  if (req.method === "GET" && assets.has(asset)) {
    try {
      const file = await readFile(new URL("../" + asset, import.meta.url));
      for(const [name,value] of headers({portfolio:asset==="portfolio.html"})) res.setHeader(name,value);
      res.setHeader("Content-Type", assets.get(asset));
      return res.end(file);
    } catch {
      return res.writeHead(404).end();
    }
  }
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/api/v26/health" && req.method === "GET") {
    res.setHeader("Content-Type", "application/json");
    return res.end(
      JSON.stringify({
        operational: false,
        scanRunning: busy,
        feedConfigured: Boolean(dir),
        fresh: Boolean(snapshot?.expires > Date.now() && snapshot.items.length),
        intervalSeconds: 300,
      }),
    );
  }
  if (req.url === "/api/v26/push") return subscribe(req, res);
  if (req.url !== "/api/v26" || req.method !== "GET") {
    res.writeHead(404).end();
    return;
  }
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify(
      snapshot?.expires > Date.now()
        ? snapshot
        : { items: [], status: "unavailable" },
    ),
  );
}).listen(Number(process.env.PORT || 8787), process.env.HOST || "127.0.0.1");
