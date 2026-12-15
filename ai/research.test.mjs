import test from "node:test";
import assert from "node:assert/strict";
import { analyzePatterns } from "./pattern-engine.mjs";
import { backtest, exitRisk } from "./backtest.mjs";
const bars = Array.from({ length: 1800 }, (_, i) => ({
  date: new Date(Date.UTC(2010, 0, i + 1)).toISOString().slice(0, 10),
  close: 100 * Math.exp(i * 0.0002 + 0.05 * Math.sin(i / 9)),
  volume: 1000 + 100 * Math.cos(i / 7),
}));
test("short history abstains", () =>
  assert.equal(analyzePatterns(bars.slice(0, 10)).status, "insufficient_data"));
test("invalid price rejected", () =>
  assert.throws(() =>
    analyzePatterns([{ date: "2020-01-01", close: 0, volume: 1 }]),
  ));
test("historical frequencies sum to one", () => {
  const r = analyzePatterns(bars);
  assert.equal(r.status, "research_only");
  assert.ok(
    Math.abs(
      Object.values(r.historicalFrequency).reduce((a, b) => a + b, 0) - 1,
    ) < 1e-9,
  );
});
test("matches precede current window", () => {
  const r = analyzePatterns(bars);
  assert.ok(r.matches.every((m) => m.i + 5 < bars.length - 1 - 20));
});
test("exit horizons", () =>
  assert.deepEqual(
    exitRisk(bars).map((r) => r.horizon),
    [1, 3, 5, 10, 20],
  ));
test("walk forward metrics", () => {
  const r = backtest(bars);
  assert.ok(r.count > 0);
  assert.ok(r.brier >= 0 && r.brier <= 2);
  assert.ok(r.baselineBrier >= 0 && r.baselineBrier <= 2);
});
