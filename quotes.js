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
  return { today, current, label, quotes };
})();
if (typeof module !== "undefined") module.exports = MarketDay;
