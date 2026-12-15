import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import Direction from "../direction.js";

const source = readFileSync(new URL("../direction-artifact.js", import.meta.url), "utf8");
const model = JSON.parse(vm.runInNewContext(source + "\nJSON.stringify(D26_DIRECTION_ARTIFACT)"));

test("archive inference matches calibrated Python model to numerical precision", () => {
  const result = Direction.archive(model, model.rows[0].symbol);
  assert.equal(result.kind, "historical");
  assert.equal(result.date, model.asOf);
  for (const { days, probability } of result.results) {
    probability.forEach((x, i) =>
      assert.ok(Math.abs(x-model.horizons[days].reference[i]) < 1e-12));
    assert.equal(Direction.formatPercentages(probability).reduce((x,y) => x+y, 0),100);
  }
});
test("all supported archive symbols return bounded and normalized outputs", () => {
  assert.ok(model.rows.length > 10);
  for (const {symbol} of model.rows) for (const {probability} of Direction.archive(model,symbol).results) {
    assert.equal(probability.length,3);
    assert.ok(probability.every(x=>x>=0&&x<=1));
    assert.ok(Math.abs(probability.reduce((a,b)=>a+b,0)-1)<1e-12);
  }
});
test("no live, no fuzzy ticker, no missing or invalid features", () => {
  assert.equal(Direction.liveStatus().kind, "unavailable");
  assert.equal(Direction.archive(model, model.rows[0].symbol + "الف"), null);
  const copy = structuredClone(model);
  copy.rows[0].features[0] = NaN;
  assert.equal(Direction.archive(copy,copy.rows[0].symbol), null);
  copy.rows.push(copy.rows[1]);
  assert.equal(Direction.archive(copy,copy.rows[1].symbol), null);
});
