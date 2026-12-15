import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import * as push from "web-push";
import { insight } from "./engine.mjs";

test("even a breached stop is observational only", () => {
  const result = insight(
    { stop: 100, ma: 110 },
    {
      price: 90,
      lower: 90,
      upper: 110,
      volume: 1000,
      tradable: true,
      buyIndividual: 0,
      sellIndividual: 900,
    },
  );
  assert.equal(result.operational, false);
  assert.equal(result.action, "مشاهدهٔ بازار");
});

test("sign test push locally, reject wrong origin and remove subscription", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "v26-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const keys = push.generateVAPIDKeys();
  Object.assign(process.env, {
    VAPID_PUBLIC: keys.publicKey,
    VAPID_PRIVATE: keys.privateKey,
    VAPID_CONTACT: "mailto:test@example.org",
    APP_ORIGIN: "https://example.org",
    MARKET_DIR: dir,
  });
  const { subscribe } = await import("./push.mjs");
  let calls = 0;
  const sign = async (...args) => {
    calls++;
    const request = push.generateRequestDetails(...args);
    assert.match(request.headers.Authorization, /^vapid /);
    assert.equal(Number(request.headers.TTL), 60);
  };
  async function request(method, origin, send = sign) {
    const r = Readable.from([
      JSON.stringify({ endpoint: "https://fcm.googleapis.com/example" }),
    ]);
    r.method = method;
    r.headers = { "content-type": "application/json", origin };
    let status;
    await subscribe(
      r,
      {
        writeHead(code) {
          status = code;
          return this;
        },
        end() {},
      },
      send,
    );
    return status;
  }
  const origin = process.env.APP_ORIGIN;
  assert.equal(await request("POST", "https://other.example"), 403);
  assert.equal(
    await request("POST", origin, async () => {
      throw Error("offline");
    }),
    502,
  );
  assert.equal(await request("POST", origin), 204);
  assert.equal((await readdir(join(dir, "subscriptions"))).length, 1);
  assert.equal(await request("DELETE", origin), 204);
  assert.equal((await readdir(join(dir, "subscriptions"))).length, 0);
  assert.equal(calls, 1);
});
