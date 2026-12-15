import test from "node:test";
import assert from "node:assert/strict";
import day from "../quotes.js";
import { normalizeMarket } from "./market.mjs";
import worker from "./worker.mjs";

test("a price expires at Tehran midnight, including when UTC is still yesterday", () => {
  const before = new Date("2025-04-01T20:29:59Z");
  const after = new Date("2025-04-01T20:30:00Z");
  assert.ok(day.current({ dEven: 20250401 }, before));
  assert.ok(!day.current({ tradeDate: "20250401" }, after));
  assert.ok(!day.current({}, before));
});
test("filter missing, stale, nonpositive and duplicate market rows", () => {
  const now = new Date("2025-04-01T09:00:00Z");
  const row = { dEven: 20250401, lVal18AFC: "test", insCode: "1", pClosing: 1 };
  const input = normalizeMarket({
    marketWatch: [
      row,
      row,
      { ...row, insCode: "2", pClosing: 0 },
      { ...row, insCode: "3", dEven: 20250331 },
      { ...row, insCode: "4" },
    ],
  });
  assert.deepEqual(
    day.quotes(input, now).map((x) => x.insCode),
    ["4"],
  );
});
test("market only accepts the fixed source and does not proxy arbitrary requests", async () => {
  for (const [path, code] of [
    ["/api/market", 503],
    ["/api/market?x=1", 400],
  ]) {
    const result = await worker.fetch(
      new Request("https://test.invalid" + path),
      { PUBLIC_MARKET_URL: "https://example.org" },
    );
    assert.equal(result.status, code);
  }
});
