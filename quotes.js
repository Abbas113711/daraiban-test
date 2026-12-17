"use strict";
const MarketDay = (globalThis.MarketDay = (() => {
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
  // GetMarketWatch publishes compact fields alongside zero-filled long fields.
  // pc is the change in price, not the closing price.
  function normalize(payload) {
    const rows = Array.isArray(payload)
      ? payload
      : (payload?.marketwatch ?? payload?.marketWatch);
    if (!Array.isArray(rows) || rows.length > 10000) throw Error("schema");
    const positive = (n) =>
      (typeof n === "number" || typeof n === "string") &&
      Number.isFinite(Number(n)) &&
      Number(n) > 0
        ? Number(n)
        : null;
    return rows.flatMap((x) => {
      if (!x || typeof x !== "object") return [];
      const insCode = String(x.insCode ?? "");
      const symbol = x.lVal18AFC?.trim?.() || x.lva?.trim?.();
      const pClosing = positive(x.pClosing) ?? positive(x.pcl);
      if (
        !/^\d{1,20}$/.test(insCode) ||
        (typeof x.insCode === "number" && !Number.isSafeInteger(x.insCode)) ||
        !symbol ||
        symbol.length > 100 ||
        !pClosing
      )
        return [];
      return [
        {
          insCode,
          lVal18AFC: symbol,
          pClosing,
          pDrCotVal: positive(x.pDrCotVal) ?? positive(x.pdv),
          priceYesterday: positive(x.priceYesterday) ?? positive(x.py),
          dEven: /^\d{8}$/.test(String(x.dEven)) ? Number(x.dEven) : 0,
        },
      ];
    });
  }
  function verifiedDetail(q, code, hit) {
    if (!q || !/^([1-9]\d{0,19})$/.test(String(code))) throw Error("identity");
    const id = String(q.insCode ?? "0");
    if (id !== "0" && id !== String(code)) throw Error("identity");
    if (
      id === "0" &&
      (!hit ||
        String(hit.insCode) !== String(code) ||
        !(Number(q.pClosing) > 0) ||
        Number(q.pClosing) !== hit.pClosing ||
        (hit.priceYesterday > 0 &&
          Number(q.priceYesterday) !== hit.priceYesterday))
    )
      throw Error("identity");
    return { ...q, insCode: String(code), dEven: q.dEven || q.date };
  }
  function partition(rows, now) {
    const list = normalize(rows);
    const counts = new Map();
    for (const x of list)
      counts.set(x.insCode, (counts.get(x.insCode) || 0) + 1);
    const unique = list.filter((x) => counts.get(x.insCode) === 1);
    return {
      today: quotes(unique, now),
      undated: unique.filter((x) => !x.dEven),
    };
  }
  function snapshot(text, now) {
    if (!text || text.length > 8388608) throw Error("size");
    const rows = normalize(JSON.parse(text.replace(/^\uFEFF/, "")));
    if (!rows.length) throw Error("schema");
    return partition(rows, now);
  }
  return {
    today,
    current,
    label,
    quotes,
    normalize,
    verifiedDetail,
    partition,
    snapshot,
    readSnapshot: (text, now) => snapshot(text, now).today,
  };
})());
if (typeof module !== "undefined") module.exports = MarketDay;
