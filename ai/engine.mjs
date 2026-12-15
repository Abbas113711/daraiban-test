import { normalizeHistory } from "./import-history.mjs";
import { analyzePatterns } from "./pattern-engine.mjs";
import { backtest } from "./backtest.mjs";

export const horizons = [1, 3, 5, 10, 20];
const positive = (x) => Number.isFinite(x) && x > 0;
const validFee = (x) => Number.isFinite(x) && x >= 0 && x < 1;

// Reviewed daily records, oldest first. Prices and exchange bounds in rials.
export function validate(rows, lastSession) {
  const bars = normalizeHistory(rows);
  if (!bars.length || bars.at(-1).date !== lastSession)
    throw Error("Missing session");
  for (const [i, r] of rows.entries()) {
    if (
      r.date !== bars[i].date ||
      ![r.close, r.volume, r.raw, r.yesterday, r.lowLimit, r.highLimit].every(
        positive,
      ) ||
      r.lowLimit > r.raw ||
      r.raw > r.highLimit ||
      typeof r.tradable !== "boolean" ||
      !validFee(r.buyFee) ||
      !validFee(r.sellFee)
    )
      throw Error("Invalid market data");
    if (i) {
      const prior = rows[i - 1];
      const expected = (prior.close * r.raw) / r.yesterday;
      if (
        !positive(expected) ||
        Math.abs(expected - r.close) > expected * 0.0001
      )
        throw Error("Adjustment mismatch");
    }
  }
  if (rows.at(-1).close !== rows.at(-1).raw)
    throw Error("Incorrect adjustment anchor");
  return bars;
}

// Conservative close execution proxy. Enter next session, exit h sessions later.
// An unfilled exit invalidates the aggregate instead of dropping a trapped loss.
export function execution(rows, i, h, qty) {
  if (!Number.isSafeInteger(qty) || qty <= 0 || !horizons.includes(h))
    throw Error("Invalid order assumptions");
  const buy = rows[i + 1],
    sell = rows[i + 1 + h];
  const liquid = (r) => r?.tradable && qty <= r.volume * 0.001;
  if (!liquid(buy) || buy.raw >= buy.highLimit)
    return { status: "blocked_entry" };
  if (!liquid(sell) || sell.raw <= sell.lowLimit)
    return { status: "blocked_exit" };
  return {
    status: "estimated",
    net: (sell.close * (1 - sell.sellFee)) / (buy.close * (1 + buy.buyFee)) - 1,
  };
}

export function evaluate(rows, lastSession, qty) {
  const bars = validate(rows, lastSession);
  return horizons.map((horizon) => {
    const result = backtest(bars, { horizon, stride: 20 });
    const trades = [];
    for (let i = 750; i + 1 + horizon < bars.length; i += 20) {
      const r = analyzePatterns(bars.slice(0, i + 1), { horizon });
      if (r.historicalFrequency?.up > 0.5)
        trades.push(execution(rows, i, horizon, qty));
    }
    const filled = trades.filter((t) => t.status === "estimated");
    const trapped = trades.filter((t) => t.status === "blocked_exit").length;
    return {
      horizon,
      ...result,
      filled: filled.length,
      trapped,
      blocked: trades.length - filled.length - trapped,
      meanNet:
        filled.length && !trapped
          ? filled.reduce((s, t) => s + t.net, 0) / filled.length
          : null,
    };
  });
}

export function research(feed, lastSession) {
  if (feed.source !== "TSETMC" || feed.reviewed !== true || !feed.evidence)
    throw Error("Unverified data");
  const bars = validate(feed.rows, lastSession);
  if (bars.length < 750 || !feed.rows.at(-1).tradable)
    throw Error("Insufficient history or suspended");
  const recent = bars.slice(-20);
  const ma = recent.reduce((s, r) => s + r.close, 0) / 20;
  const high = Math.max(...recent.map((r) => r.close));
  const stop = high * 0.92;
  const close = bars.at(-1).close;
  const results = horizons.map((horizon) => {
    const r = analyzePatterns(bars, { horizon });
    return { horizon, n: r.count, frequency: r.historicalFrequency };
  });
  const eps = feed.trailingEPS;
  return {
    date: lastSession,
    close,
    ma,
    stop,
    results,
    pe: positive(eps) && feed.epsDate === lastSession ? close / eps : null,
  };
}

export function insight(daily, quote) {
  const { price, volume, buyIndividual, sellIndividual, lower, upper } = quote;
  if (
    ![price, volume, lower, upper].every(positive) ||
    price < lower ||
    price > upper ||
    quote.tradable !== true ||
    ![buyIndividual, sellIndividual].every(
      (x) => Number.isFinite(x) && x >= 0 && x <= volume,
    )
  )
    throw Error("Invalid quote");
  const flow = buyIndividual - sellIndividual;
  const action =
    price <= daily.stop
      ? "ریسک ریزش"
      : price < daily.ma && flow < 0
        ? "بررسی خروج پله‌ای"
        : price > daily.ma && flow > 0 && price < upper
          ? "بررسی ورود"
          : "بررسی نگهداری";
  return { ...daily, price, flow, action };
}
