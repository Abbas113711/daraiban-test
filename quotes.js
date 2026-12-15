"use strict";
const MarketDay = (() => {
  const tehran = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tehran" });
  const today = (now = new Date()) => tehran.format(now).replaceAll("-", "");
  function current(item, now) {
    return String(item?.dEven ?? item?.tradeDate ?? item?.date) === today(now);
  }
  function label(value) {
    const s = String(value);
    if (!/^\d{8}$/.test(s)) return "تاریخ نامعتبر";
    const date = new Date(
      s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6) + "T12:00:00Z",
    );
    return Number.isFinite(+date) && today(date) === s
      ? date.toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" })
      : "تاریخ نامعتبر";
  }
  function quotes(list, now) {
    const entries = new Map(),
      duplicates = new Set();
    for (const item of list) {
      if (
        !current(item, now) ||
        !/^\d{1,20}$/.test(String(item.insCode)) ||
        typeof item.lVal18AFC !== "string" ||
        !item.lVal18AFC.trim() ||
        !Number.isFinite(item.pClosing) ||
        item.pClosing <= 0
      )
        continue;
      const code = String(item.insCode);
      if (entries.has(code)) duplicates.add(code);
      entries.set(code, item);
    }
    for (const code of duplicates) entries.delete(code);
    return [...entries.values()];
  }
  function readSnapshot(text, now) {
    if (!text || text.length > 8388608) throw Error("size");
    const payload = JSON.parse(text.replace(/^\uFEFF/, ""));
    const list = Array.isArray(payload)
      ? payload
      : (payload?.marketwatch ?? payload?.marketWatch);
    if (!Array.isArray(list) || list.length > 10000) throw Error("schema");
    const filtered = list
      .filter(
        (x) =>
          x &&
          typeof x.lVal18AFC === "string" &&
          x.lVal18AFC.length <= 100 &&
          /^\d{8}$/.test(String(x.dEven)),
      )
      .map((x) => ({
        insCode: String(x.insCode),
        lVal18AFC: x.lVal18AFC,
        dEven: x.dEven,
        pClosing: Number(x.pClosing ?? x.pc),
        priceYesterday: Number(x.priceYesterday),
      }))
      .filter((x) => Number.isSafeInteger(x.pClosing));
    if (!filtered.length) throw Error("schema");
    return quotes(filtered, now);
  }
  return { today, current, label, quotes, readSnapshot };
})();
if (typeof module !== "undefined") module.exports = MarketDay;
