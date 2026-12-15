"use strict";
// User-selected stress scenario, not an order or a forecast. Values in tomans.
function riskScenario(cost, qty, value, peak, drop, fee) {
  if (
    ![cost, qty, value, peak, drop, fee].every(Number.isFinite) ||
    cost <= 0 ||
    qty <= 0 ||
    value <= 0 ||
    peak < value / qty ||
    drop < 0 ||
    drop >= 100 ||
    fee < 0 ||
    fee >= 100
  )
    return null;
  const proceeds = 1 - fee / 100;
  const net = value * proceeds;
  const breakEven = cost / (qty * proceeds);
  const floor = peak * (1 - drop / 100);
  return {
    breakEven,
    floor,
    profit: net - cost,
    atFloor: floor * qty * proceeds - cost,
    drawdown: 100 * (1 - value / (qty * peak)),
    cushion: 100 * (1 - cost / net),
  };
}
if (typeof module !== "undefined") module.exports = riskScenario;
