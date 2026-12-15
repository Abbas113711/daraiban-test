import test from "node:test";
import assert from "node:assert/strict";
import { execution, validate, research, insight } from "./engine.mjs";
import { validEndpoint } from "./push.mjs";
import { reconcile } from "./tsetmc.mjs";

// Unit fixtures only. Never used as market observations or reported returns.
const rows = [100, 101, 102].map((raw, i) => ({
  date: "2024-01-0" + (i + 1),
  close: raw,
  raw,
  yesterday: raw - 1,
  volume: 10000,
  lowLimit: 90,
  highLimit: 110,
  tradable: true,
  buyFee: 0.01,
  sellFee: 0.01,
}));
const last = rows.at(-1).date;
test("invalid calendar, stale date and bad adjustment fail closed", () => {
  assert.equal(validate(rows, last).length, 3);
  assert.throws(() => validate(rows, "2024-01-04"));
  assert.throws(() =>
    validate([{ ...rows[0], date: "2024-02-31" }], "2024-02-31"),
  );
  assert.throws(() =>
    validate([{ ...rows[0], close: 50 }, ...rows.slice(1)], last),
  );
  assert.throws(() => research({ rows }, last));
});
test("fees and delayed entry", () => {
  assert.equal(execution(rows, 0, 1, 1).net, (102 * 0.99) / (101 * 1.01) - 1);
});
test("illiquidity, queues and suspension", () => {
  assert.equal(execution(rows, 0, 1, 11).status, "blocked_entry");
  assert.equal(
    execution([rows[0], { ...rows[1], highLimit: 101 }, rows[2]], 0, 1, 1)
      .status,
    "blocked_entry",
  );
  for (const patch of [{ lowLimit: 102 }, { tradable: false }])
    assert.equal(
      execution([...rows.slice(0, 2), { ...rows[2], ...patch }], 0, 1, 1)
        .status,
      "blocked_exit",
    );
});
test("source mismatches rejected", () => {
  const raw = { source: "TSETMC", bars: rows };
  reconcile(rows, raw);
  assert.throws(() => reconcile([rows[0], rows[2]], raw));
});
test("no signals for invalid quotes", () =>
  assert.throws(() => insight({}, {})));
test("restrict push destinations", () => {
  assert.ok(validEndpoint("https://fcm.googleapis.com/example"));
  assert.ok(!validEndpoint("https://localhost/"));
  assert.ok(!validEndpoint("https://fcm.googleapis.com.example.org/"));
});
