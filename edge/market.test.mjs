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

import { quote } from "./market.mjs";
test("manual feed is date gated and excludes unrelated files", () => {
  const now = new Date("2025-04-01T10:00:00Z");
  const row = {
    insCode: "1",
    lVal18AFC: "test",
    dEven: 20250401,
    pClosing: 100,
  };
  assert.throws(() => day.readSnapshot('{"state":{}}', now));
  assert.equal(
    day.readSnapshot(JSON.stringify({ marketWatch: [row] }), now).length,
    1,
  );
  assert.equal(
    day.readSnapshot(JSON.stringify([row]), new Date("2025-04-03T10:00:00Z"))
      .length,
    0,
  );
  assert.equal(day.readSnapshot(JSON.stringify([row, row]), now).length, 0);
});
test("quote lookup validates route, instrument identity and upstream host", async () => {
  const path = "ClosingPrice/GetClosingPriceInfo/123";
  const request = (slug) =>
    new Request("https://lab.invalid/api/quote/" + slug);
  let calls = 0;
  const send = async (url, options) => {
    calls++;
    assert.equal(url, "https://cdn.tsetmc.com/api/" + path);
    assert.equal(options.redirect, "error");
    return Response.json({
      closingPriceInfo: { insCode: "123", pClosing: 100 },
    });
  };
  for (const slug of [
    "other",
    path + "?q=1",
    "Instrument/GetInstrumentSearch/%2F",
  ]) {
    assert.equal((await quote(request(slug), send)).status, 400);
  }
  assert.equal(calls, 0);
  assert.equal((await quote(request(path), send)).status, 200);
  assert.equal(
    (
      await quote(request(path), async () =>
        Response.json({ closingPriceInfo: { insCode: "456" } }),
      )
    ).status,
    502,
  );
});
