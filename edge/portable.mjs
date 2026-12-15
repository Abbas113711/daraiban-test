// Build the user-downloadable version without an HTTP server or a service worker.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (name) => readFileSync(root + name, "utf8");
const image = (name) =>
  "data:image/png;base64," + readFileSync(root + name).toString("base64");
const script = (source) =>
  "<script>" + source.replaceAll(/<\/script/gi, "<\\/script") + "</script>";
function inline(html) {
  return html
    .replace(
      /<link rel="stylesheet" href="\.\/([^"?]+)[^"]*">/g,
      (_, name) => "<style>" + read(name) + "</style>",
    )
    .replace(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>/g, "")
    .replace(
      /src="\.\/(?:logo|icon-192)\.png"/g,
      'src="' + image("icon-192.png") + '"',
    )
    .replace(/<script src="\.\/([^"?]+)[^"]*"><\/script>/g, (_, file) =>
      script(read(file)),
    );
}
const portfolio = inline(read("portfolio.html"));
const reports = {
  recent: JSON.parse(read("ai/recent.json")),
  results: JSON.parse(read("ai/results.json")),
};
let source = read("shell.js")
  .replace(
    "frame.src = './portfolio.html?r=25.8.6-ai';",
    () => "frame.srcdoc=" + JSON.stringify(portfolio) + ";",
  )
  .replace(
    /const response=await fetch\("\.\/ai\/"[\s\S]*?return response.json\(\);/,
    () => "return " + JSON.stringify(reports) + "[name];",
  )
  .replace(/  navigator.serviceWorker\?\.register.*\n/, "")
  .replace(
    /  try \{\s+const response = await fetch\('\/api\/market'[\s\S]*?catch \(_\) \{\}/,
    "",
  )
  .replace(
    "const slot = 'daraiban.v24.test.encrypted'",
    "const slot = 'daraiban.v25.portable.encrypted'",
  );
const bundled = buildSync({
  stdin: { contents: source, resolveDir: root },
  bundle: true,
  format: "iife",
  write: false,
}).outputFiles[0].text;
const page = inline(
  read("index.html")
    .replace(
      /<script [^>]*src="\.\/(?:push-test|shell).js[^"]*"><\/script>/g,
      "",
    )
    .replace(
      /<details class="security-card"><summary>آزمایش اعلان[\s\S]*?<\/details>/,
      "",
    )
    .replace(
      '<main id="gate">',
      '<main id="gate"><p id="compat">برای اجرای فایل، آن را از پوشهٔ دانلود با مرورگر باز کنید. اگر این پیام ماند، از نسخهٔ HTTPS استفاده کنید.</p>',
    ),
);
writeFileSync(
  process.argv[2],
  page.replace(
    "</body>",
    () =>
      script('document.getElementById("compat").remove();' + bundled) +
      "</body>",
  ),
);
