import { copyFile, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL(".", import.meta.url));
const stage = await mkdtemp(join(root, ".wrangler-stage-"));
await mkdir(join(stage, "ai"));
for (const file of [
  "index.html",
  "icon-192.png",
  "icon-512.png",
  "manifest.json",
  "sw.js",
  "radar.js",
  "risk.js",
  "ai/results.json",
  "ai/recent.json",
])
  await copyFile(join(root, "..", file), join(stage, file));
await rm(join(root, "dist"), { recursive: true, force: true });
await rename(stage, join(root, "dist"));
