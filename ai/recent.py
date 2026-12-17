"""External replay. Read only as-of fields from the secondary research archive."""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import fbeta_score
from xgboost import XGBClassifier

from benchmark import FEATURES, H, dataset, load, split

REV = "c15f9c4db94ed4b2bad4ed72456aa51763671026"
SHA = "355638de1622dcdb6542398d573d310d525a877de60adaf4f8027e5a349bb22e"


def frame(raw):
    raw = raw.sort_values(["Ticker", "Jalali_Date"]).copy()
    if raw.duplicated(["Ticker", "Jalali_Date"]).any() or not (
        (raw["Adj Final"] > 0) & (raw.Volume > 0) & (raw.Suspended == 0)
    ).all():
        raise ValueError("Invalid archive row")
    parts = []
    for _, g in raw.groupby("Ticker"):
        g = g.copy()
        price = g["Adj Final"]
        for h in (1, 5, 20):
            g[f"r{h}"] = price.pct_change(h)
        g["activity"] = np.log(g.Volume / g.Volume.rolling(20).mean())
        g["volatility"] = g.r1.rolling(20).std()
        g["drawdown"] = price / price.rolling(20).max() - 1
        g["flow"] = ((g.Vol_Sell_R-g.Vol_Buy_R)/g.Volume).rolling(5).mean()
        g["end"] = g.Jalali_Date.shift(-H)
        future = pd.concat([price.shift(-j) for j in range(1,H+1)], axis=1)
        g["trough"] = future.min(axis=1,skipna=False) / price - 1
        g["sample"] = np.arange(len(g)) % H == 0
        parts.append(g)
    data = pd.concat(parts)
    daily = data.groupby("Jalali_Date").r1.agg(["mean","count"])
    factor = 1 + daily["mean"].where(daily["count"] >= 10)
    data["market"] = data.Jalali_Date.map(factor.rolling(20).apply(np.prod,raw=True)-1)
    data = data.dropna(subset=FEATURES+["flow","trough","end"]).copy()
    data["event"] = data.trough <= -.05
    return data


def metrics(d, name, threshold):
    alarms = d[name] >= threshold
    hits = int((alarms & d.event).sum())
    return dict(brier=float(((d[name]-d.event)**2).mean()), flags=int(alarms.sum()),
                hits=hits, precision=hits/int(alarms.sum()) if alarms.any() else None,
                recall=hits/int(d.event.sum()) if d.event.any() else None)


def run(old, recent):
    if hashlib.sha256(Path(recent).read_bytes()).hexdigest() != SHA:
        raise ValueError("Unrecognized panel")
    raw = pd.read_csv(recent, usecols=["Ticker","Jalali_Date","Adj Final","Volume",
                                       "Vol_Buy_R","Vol_Sell_R","Suspended"])
    train, _, _ = split(dataset(load(old)))
    xgb = XGBClassifier(n_estimators=80, max_depth=3, learning_rate=.05, n_jobs=2, random_state=42)
    xgb.fit(train[FEATURES],train.event)
    d = frame(raw)
    d["xgb"] = xgb.predict_proba(d[FEATURES])[:,1]
    fit = d[(d.Jalali_Date >= "1401-01-01") & (d.end < "1402-01-01")]
    cols = ["xgb","flow","drawdown","volatility"]
    model = LogisticRegression(max_iter=500).fit(fit[cols],fit.event)
    d["adapted"] = model.predict_proba(d[cols])[:,1]
    d["base"] = fit.event.mean()
    dev = d[d["sample"] & (d.Jalali_Date >= "1402-01-01") & (d.end < "1403-01-01")]
    test = d[d["sample"] & (d.Jalali_Date >= "1403-01-01")]
    assert fit.end.max() < dev.Jalali_Date.min() and dev.end.max() < test.Jalali_Date.min()
    # Check point-in-time features without future observations.
    short = frame(raw[raw.Jalali_Date < "1403-01-01"])
    pd.testing.assert_frame_equal(short[FEATURES+["flow"]], d[d.end < "1403-01-01"][FEATURES+["flow"]])
    cutoff = max([.1,.15,.2,.25,.3,.35,.4,.45,.5],
                 key=lambda t: fbeta_score(dev.event, dev.adapted>=t,beta=2))
    # Exploratory, not a deployment threshold. Fix the review budget on 1402.
    review = float(dev.xgb.quantile(.90))
    def report(group):
        return dict(n=len(group), events=int(group.event.sum()), base=metrics(group,"base",.5),
                    original=metrics(group,"xgb",.5), review=metrics(group,"xgb",review), adapted=metrics(group,"adapted",cutoff))
    return dict(source=REV, through=raw.Jalali_Date.max(), first=test.Jalali_Date.min(),
                last=test.end.max(), symbols=sorted(test.Ticker.unique()), threshold=cutoff,
                review_threshold=review, test=report(test), years={year:report(g) for year,g in test.groupby(test.Jalali_Date.str[:4])},
                operational=False)


if __name__ == "__main__":
    print(json.dumps(run(*sys.argv[1:]),ensure_ascii=False,indent=2,allow_nan=False))
