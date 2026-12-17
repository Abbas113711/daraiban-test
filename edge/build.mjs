import {assets} from "./files.mjs";
import { copyFile, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL(".", import.meta.url));
const stage = await mkdtemp(join(root, ".wrangler-stage-"));
await mkdir(join(stage, "ai"));
for (const file of assets)
  await copyFile(join(root, "..", file), join(stage, file));
await rm(join(root, "dist"), { recursive: true, force: true });
await rename(stage, join(root, "dist"));
