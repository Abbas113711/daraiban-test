import { analyzePatterns } from "./pattern-engine.mjs";
export function exitRisk(bars, options = {}) {
  return [1, 3, 5, 10, 20].map((horizon) => {
    const r = analyzePatterns(bars, { ...options, horizon });
    if (r.status !== "research_only") return { horizon, status: r.status };
    const drawdowns = r.matches.map((m) =>
      Math.min(
        0,
        ...bars
          .slice(m.i + 1, m.i + horizon + 1)
          .map((b) => b.close / bars[m.i].close - 1),
      ),
    );
    return {
      horizon,
      status: "research_only",
      sampleSize: r.count,
      lossFrequency: r.historicalFrequency.down,
      drawdownFrequency:
        drawdowns.filter((x) => x <= -r.threshold).length / r.count,
      threshold: r.threshold,
    };
  });
}
export function backtest(
  bars,
  { start = 750, stride = 10, horizon = 5, threshold = 0.03, ...options } = {},
) {
  if (
    ![start, stride, horizon].every((x) => Number.isInteger(x) && x > 0) ||
    stride < horizon
  )
    throw Error("Invalid validation settings");
  let count = 0,
    skipped = 0,
    brier = 0,
    baselineBrier = 0,
    correct = 0;
  for (let i = start; i + horizon < bars.length; i += stride) {
    const r = analyzePatterns(bars.slice(0, i + 1), {
      ...options,
      horizon,
      threshold,
    });
    if (r.status !== "research_only") {
      skipped++;
      continue;
    }
    const classify = (x) =>
      x >= threshold ? "up" : x <= -threshold ? "down" : "neutral";
    const actual = classify(bars[i + horizon].close / bars[i].close - 1);
    const keys = ["up", "down", "neutral"],
      base = { up: 0, down: 0, neutral: 0 };
    let total = 0;
    for (let j = 0; j + horizon <= i; j += horizon) {
      base[classify(bars[j + horizon].close / bars[j].close - 1)]++;
      total++;
    }
    for (const k of keys) {
      const y = Number(k === actual);
      brier += (r.historicalFrequency[k] - y) ** 2;
      baselineBrier += (base[k] / total - y) ** 2;
    }
    correct += Number(
      keys.reduce((a, b) =>
        r.historicalFrequency[a] >= r.historicalFrequency[b] ? a : b,
      ) === actual,
    );
    count++;
  }
  return {
    status: count ? "research_only" : "insufficient_data",
    count,
    skipped,
    accuracy: count ? correct / count : null,
    brier: count ? brier / count : null,
    baselineBrier: count ? baselineBrier / count : null,
  };
}
