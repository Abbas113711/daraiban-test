// Reproduce a historical research run. This path never populates the live feed.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { normalizeHistory } from "./import-history.mjs";
import { backtest } from "./backtest.mjs";

function csv(path, hash) {
  const file = readFileSync(path);
  if (createHash("sha256").update(file).digest("hex") !== hash)
    throw Error("Snapshot checksum mismatch");
  return file
    .toString()
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.split(","));
}
const prices = csv(
  process.argv[2],
  "a5669c44ca767bb2feb76a93ff6ffa452db5c1a0673355c13afae044e1b91c83",
);
const factors = new Map(
  csv(
    process.argv[3],
    "0086dd1d5b85ec8bd48ccba022227345e574a41a595f83c14227457b08d3bdc1",
  ),
);
let prev;
const bars = normalizeHistory(
  prices
    .filter(([date]) => date < "2025-01-01")
    .map(([date, , , , price, , volume, , yesterday]) => {
      const close = Number(price) * Number(factors.get(date));
      if (
        prev &&
        Math.abs(prev - Number(yesterday) * Number(factors.get(date))) >
          prev * 1e-6
      )
        throw Error("Adjustment mismatch " + date);
      prev = close;
      return { date, close, volume };
    }),
);
const start = bars.findIndex((b) => b.date >= "2020-01-01");
console.log({
  rows: bars.length,
  first: bars[0].date,
  test: bars[start].date,
  last: bars.at(-1).date,
});
for (const horizon of [1, 3, 5, 10, 20]) {
  console.log({ horizon, ...backtest(bars, { start, horizon, stride: 20 }) });
}
