import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync, verify } from "node:crypto";
import worker, { testPush } from "./worker.mjs";
import riskScenario from "../risk.js";

test("no signal or key without configured service", async () => {
  for (const [path, code] of [
    ["", 200],
    ["/health", 200],
    ["/push", 503],
  ]) {
    const r = await worker.fetch(
      new Request("https://lab.example/api/v26" + path),
      {},
    );
    assert.equal(r.status, code);
    const d = await r.json();
    assert.ok(!d.operational && !d.key && !d.items?.length);
  }
});

test("sign empty Android and Apple push requests without network access", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const key = privateKey.export({ format: "jwk" });
  const contact = "mailto:test@example.org";
  for (const origin of [
    "https://web.push.apple.com",
    "https://fcm.googleapis.com",
  ]) {
    const ok = await testPush(
      origin + "/example",
      key,
      contact,
      async (url, opts) => {
        const [jwt, k] = opts.headers.Authorization.replace(
          "vapid t=",
          "",
        ).split(", k=");
        const [head, body, sig] = jwt.split(".");
        assert.equal(Buffer.from(k, "base64url").length, 65);
        assert.equal(JSON.parse(Buffer.from(body, "base64url")).aud, origin);
        assert.ok(
          verify(
            "sha256",
            Buffer.from(head + "." + body),
            { key: publicKey, dsaEncoding: "ieee-p1363" },
            Buffer.from(sig, "base64url"),
          ),
        );
        assert.equal(opts.redirect, "error");
        return new Response(null, { status: 201 });
      },
    );
    assert.ok(ok);
  }
  await assert.rejects(testPush("https://example.org/invalid", key, contact));
});

test("scenario respects transaction costs and invalid inputs", () => {
  const r = riskScenario(900, 10, 1000, 100, 8, 0.5);
  assert.equal(r.profit, 95);
  assert.ok(Math.abs(r.atFloor - 15.4) < 1e-8);
  assert.equal(riskScenario(900, 10, 1000, 90, 8, 0.5), null);
  assert.equal(riskScenario(900, 10, 1000, 100, 8, 100), null);
});
