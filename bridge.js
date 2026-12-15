"use strict";

const bridge = parent !== window && parent.openPortfolio?.(window);
if (!bridge) {
  window.stop();
  throw new Error("Vault is locked");
}
const financeStorage = Object.freeze({
  getItem: (key) => bridge.read(key),
  setItem: (key, value) => bridge.write(key, String(value)),
  removeItem: (key) => bridge.write(key, null),
});

let marketFeed;
function clearMarketFeed() {
  marketFeed = undefined;
}
async function marketQuote(path) {
  marketFeed ??= bridge.market();
  let data;
  try {
    data = await marketFeed;
  } catch {
    data = [];
  }
  const [operation, action, value] = path.split("/");
  if (operation === "Instrument" && action === "GetInstrumentSearch") {
    const symbol = normSymbol(decodeURIComponent(value));
    const hits = data.filter((item) => normSymbol(item.lVal18AFC) === symbol);
    return hits.length ? { instrumentSearch: hits } : bridge.quote(path);
  }
  if (operation === "ClosingPrice" && action === "GetClosingPriceInfo") {
    const hit = data.find((item) => item.insCode === value);
    if (hit && MarketDay.current(hit)) return { closingPriceInfo: hit };
    const detail = await bridge.quote(path);
    return {
      closingPriceInfo: MarketDay.verifiedDetail(
        detail?.closingPriceInfo,
        value,
        hit,
      ),
    };
  }
  throw new Error("درخواست بازار نامعتبر است.");
}
