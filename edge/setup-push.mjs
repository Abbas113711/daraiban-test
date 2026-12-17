// Run only after creating the lab Worker. Keep private key material off disk.
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { fileURLToPath } from "node:url";
const cwd = fileURLToPath(new URL(".", import.meta.url));
const cli = fileURLToPath(
  new URL("node_modules/wrangler/bin/wrangler.js", import.meta.url),
);
const run = (args, input) =>
  execFileSync(process.execPath, [cli, "secret", ...args], {
    cwd,
    input,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "inherit"],
  });
const contact = process.argv[2];
if (!/^mailto:[^@\s]+@[^@\s]+$/.test(contact))
  throw Error("Supply a contact as mailto:address");
const secrets = JSON.parse(run(["list", "--format", "json"]));
if (
  !Array.isArray(secrets) ||
  secrets.some((s) => s.name === "VAPID_JWK" || s.name === "VAPID_CONTACT")
)
  throw Error("Existing or unknown settings. Refusing to replace keys.");
const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
run(
  ["bulk"],
  JSON.stringify({
    VAPID_JWK: JSON.stringify(privateKey.export({ format: "jwk" })),
    VAPID_CONTACT: contact,
  }),
);
console.log("Push test keys installed. Check /api/v26/health.");
