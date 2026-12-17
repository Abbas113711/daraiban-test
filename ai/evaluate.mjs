import { readFile } from "node:fs/promises";
import { evaluate } from "./engine.mjs";
const [file, session, quantity] = process.argv.slice(2);
const data = JSON.parse(await readFile(file, "utf8"));
const qty = Number(quantity);
if (
  !Number.isSafeInteger(qty) ||
  qty < 1 ||
  data.reviewed !== true ||
  data.source !== "TSETMC" ||
  !data.evidence
)
  throw Error("Reviewed input and positive share count required");
console.table(evaluate(data.rows, session, qty));
