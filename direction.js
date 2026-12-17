"use strict";

const Direction26 = (() => {
  const finiteVector = (x, n) =>
    Array.isArray(x) && x.length === n && x.every(Number.isFinite);
  function probabilities(spec, features) {
    const n = features?.length;
    if (!Number.isSafeInteger(n) || n < 1 || !finiteVector(features, n) ||
        !finiteVector(spec?.mean, n) || !finiteVector(spec.scale, n) ||
        !spec.scale.every(x => x > 0) || !finiteVector(spec.intercept, 3) ||
        !Array.isArray(spec.coefficients) || spec.coefficients.length !== 3 ||
        !spec.coefficients.every(x => finiteVector(x, n)) ||
        !(Number.isFinite(spec.temperature) && spec.temperature > 0))
      return null;
    const z = features.map((x, i) => (x - spec.mean[i]) / spec.scale[i]);
    const logits = spec.coefficients.map((row, k) =>
      row.reduce((sum, v, i) => sum + v * z[i], spec.intercept[k]) / spec.temperature);
    if (!logits.every(Number.isFinite)) return null;
    const max = Math.max(...logits);
    const numerators = logits.map(x => Math.exp(x - max));
    const sum = numerators.reduce((a, b) => a + b, 0);
    return numerators.map(x => x / sum); // class order: down, neutral, up
  }
  function archive(model, symbol) {
    if (model?.version !== "archive-v1" || !Array.isArray(model.rows) ||
        !Array.isArray(model.featureNames) || !/^\d{4}-\d{2}-\d{2}$/.test(model.asOf) ||
        typeof symbol !== "string" || !symbol)
      return null;
    const rows = model.rows.filter(row => row.symbol === symbol);
    if (rows.length !== 1 || !finiteVector(rows[0].features, model.featureNames.length))
      return null;
    const results = [1, 3].map(days => ({
      days, probability: probabilities(model.horizons?.[days], rows[0].features),
    }));
    return results.every(r => r.probability) ? { kind: "historical", date: model.asOf, results } : null;
  }
  function formatPercentages(values) {
    const points = values.map(x => x * 100);
    const whole = points.map(Math.floor);
    const missing = 100 - whole.reduce((a,b) => a + b, 0);
    const rank = points.map((x,i) => [x - whole[i],i]).sort((a,b) => b[0]-a[0]);
    for (let i=0; i<missing; i++) whole[rank[i][1]]++;
    return whole;
  }
  // Trained on a small secondary panel; deliberately no live inference path.
  // Do not remove this gate until a production model and trusted feed are validated.
  const liveStatus = () => ({ kind: "unavailable", reason: "unverified_live_feed_and_model" });
  return { probabilities, archive, liveStatus, formatPercentages };
})();
if (typeof module !== "undefined") module.exports = Direction26;
