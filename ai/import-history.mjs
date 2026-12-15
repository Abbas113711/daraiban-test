import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { backtest, exitRisk } from "./backtest.mjs";
// Input: verified adjusted daily history, JSON array of {date,close,volume}.
// Provider integration is deliberately separate; never substitute fabricated prices.
export function normalizeHistory(rows) {
  if (!Array.isArray(rows)) throw Error("Expected array");
  const bars = rows
    .map((r) => {
      if (
        typeof r.date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(r.date) ||
        !Number.isFinite(Date.parse(r.date)) ||
        new Date(r.date).toISOString().slice(0, 10) !== r.date ||
        r.close == null ||
        r.volume == null ||
        r.close === "" ||
        r.volume === ""
      )
        throw Error("Invalid row");
      const close = Number(r.close),
        volume = Number(r.volume);
      if (
        !Number.isFinite(close) ||
        close <= 0 ||
        !Number.isFinite(volume) ||
        volume < 0
      )
        throw Error("Invalid price or volume");
      return { date: r.date, close, volume };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  if (bars.some((b, i) => i && b.date === bars[i - 1].date))
    throw Error("Duplicate date");
  return bars;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href &&
  process.argv[2]
) {
  const bars = normalizeHistory(
    JSON.parse(await readFile(process.argv[2], "utf8")),
  );
  console.log(
    JSON.stringify(
      {
        dataCount: bars.length,
        lastDate: bars.at(-1)?.date,
        validation: backtest(bars),
        exitRisk: exitRisk(bars),
      },
      null,
      2,
    ),
  );
}
