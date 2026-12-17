import { pathToFileURL } from "node:url";
import { writeFile } from "node:fs/promises";
const base = "https://cdn.tsetmc.com/api/ClosingPrice/";
async function get(path, key) {
  const res = await fetch(base + path, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw Error("TSETMC HTTP " + res.status);
  const data = await res.json();
  if (!Array.isArray(data[key])) throw Error("Unexpected TSETMC response");
  return data[key];
}
export async function fetchHistory(code) {
  if (typeof code !== "string" || !/^\d{10,20}$/.test(code))
    throw Error("Invalid instrument code");
  const rows = await get(
    "GetClosingPriceDailyList/" + code + "/0",
    "closingPriceDaily",
  );
  if (!rows.length) throw Error("Empty history");
  const bars = rows
    .map((r) => {
      const d = String(r.dEven);
      if (
        !/^\d{8}$/.test(d) ||
        !Number.isFinite(r.pClosing) ||
        r.pClosing <= 0 ||
        !Number.isFinite(r.qTotTran5J) ||
        r.qTotTran5J < 0
      )
        throw Error("Invalid history row");
      return {
        date: d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6),
        close: r.pClosing,
        yesterday: r.priceYesterday,
        volume: r.qTotTran5J,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  if (bars.some((b, i) => i && b.date === bars[i - 1].date))
    throw Error("Duplicate dates");
  await new Promise((r) => setTimeout(r, 1000));
  const adjustments = await get("GetPriceAdjustList/" + code, "priceAdjust");
  return {
    source: "TSETMC",
    code,
    fetchedAt: new Date().toISOString(),
    status: "raw_unverified",
    bars,
    adjustments,
    warning:
      "Do not use for forecasting until corporate action adjustment is independently verified.",
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href &&
  process.argv[2] &&
  process.argv[3]
) {
  const result = await fetchHistory(process.argv[2]);
  await writeFile(process.argv[3], JSON.stringify(result, null, 2));
  console.log("Raw records:", result.bars.length);
}

// Archive disclosures for review. Filing metadata alone cannot validate EPS.
export async function disclosures(symbol) {
  if (typeof symbol !== "string" || !symbol.trim())
    throw Error("Missing symbol");
  const url = new URL("https://search.codal.ir/api/search/v2/q");
  url.searchParams.set("Symbol", symbol);
  url.searchParams.set("PageNumber", "1");
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw Error("Codal HTTP " + res.status);
  const { Letters } = await res.json();
  if (!Array.isArray(Letters)) throw Error("Invalid Codal response");
  return Letters.filter((x) => x.Symbol === symbol).map(
    ({ Title, PublishDateTime, TracingNo }) => ({
      Title,
      PublishDateTime,
      TracingNo,
    }),
  );
}

// Confirm an independently supplied adjusted series against raw TSETMC closes.
export function reconcile(rows, raw) {
  const index = new Map(raw.bars.map((b) => [b.date, b]));
  if (!rows.length || raw.source !== "TSETMC") throw Error("Missing source");
  for (const r of rows) {
    const b = index.get(r.date);
    if (
      !b ||
      b.close !== r.raw ||
      b.volume !== r.volume ||
      b.yesterday !== r.yesterday
    )
      throw Error("Source mismatch " + r.date);
  }
  const dates = raw.bars.filter(
    (b) => b.date >= rows[0].date && b.date <= rows.at(-1).date && b.volume > 0,
  );
  if (dates.length !== rows.length) throw Error("Missing trading days");
}

// Optional online check of the supplied closing quote, never a stale fallback.
export async function checkQuote(q, sessionDate) {
  if (!/^\d{10,20}$/.test(q.code)) throw Error("Invalid code");
  const response = await fetch(base + "GetClosingPriceInfo/" + q.code, {
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error("TSETMC HTTP " + response.status);
  const { closingPriceInfo: row } = await response.json();
  if (!row || String(row.dEven) !== sessionDate.replaceAll("-", "") ||
      row.pClosing !== q.price || row.qTotTran5J !== q.volume)
    throw Error("Live quote mismatch");
}
