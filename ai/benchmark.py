"""Offline exit-risk research only. No artifact from this script authorizes a trade."""
import hashlib
import io
import json
import sys
import zipfile

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier
from lightgbm import LGBMClassifier

REV = "860369ca5b702a03af1851d9fc2e590818f82fea"
FEATURES = ["r1", "r5", "r20", "volatility", "drawdown", "activity", "market"]
H = 5


def load(path):
    digest = hashlib.sha256()
    frames = []
    with zipfile.ZipFile(path) as z:
        for name in sorted(z.namelist()):
            if name.endswith(".csv"):
                raw = z.read(name)
                digest.update(raw)
                frames.append(pd.read_csv(io.BytesIO(raw)))
    if digest.hexdigest() != "19f054e28f37d5a07af8c2bdb25fe4d348b68ecf5990a807fa632c477eb73cc6":
        raise ValueError("Unrecognized DeepNet archive")
    panel = pd.concat(frames, ignore_index=True)
    panel.columns = panel.columns.str.strip("<>").str.lower()
    panel["date"] = pd.to_datetime(panel.dtyyyymmdd, format="%Y%m%d")
    if panel.duplicated(["ticker", "date"]).any():
        raise ValueError("Duplicate observation")
    return panel[panel.date.between("2011-06-01", "2021-06-30")].sort_values("date")


def features(g):
    g = g.copy()
    # OPEN is the reference price, FIRST the first trade. Do not bridge resets.
    r = (g.close / g.open.where(g.open > 0)).where(g.vol > 0)
    g["r1"] = r - 1
    for h in (5, 20):
        g[f"r{h}"] = np.exp(np.log(r).rolling(h).sum()) - 1
    g["volatility"] = r.rolling(20).std()
    price = r.cumprod()
    g["drawdown"] = price / price.rolling(20).max() - 1
    g["activity"] = np.log(g.vol / g.vol.rolling(20).mean())
    g["end"] = g.date.shift(-H)
    path = pd.concat([r.shift(-j) for j in range(1, H+1)], axis=1).cumprod(axis=1, skipna=False)
    g["trough"] = path.min(axis=1, skipna=False) - 1
    g["hold"] = path[H-1] - 1
    g["sale"] = path[0] - 1
    # Stress proxy only: one-price adverse bars or near-limit moves.
    locked = g.high.eq(g.low) | (g.low <= 0)
    liquid = g.vol.ge(1000000)
    g["sellable"] = (liquid & ~locked & (r > .955)).shift(-1)
    g["buyable"] = (liquid & ~locked & (r < 1.045)).shift(-H)
    g["sample"] = np.arange(len(g)) % H == 0
    return g


def dataset(panel):
    df = pd.concat(features(g) for _, g in panel.groupby("ticker"))
    market = df.groupby("date").r1.agg(["mean", "count"])
    factor = 1 + market["mean"].where(market["count"] >= 20)
    df["market"] = df.date.map(np.exp(np.log(factor).rolling(20).sum()) - 1)
    df = df.dropna(subset=FEATURES + ["end", "trough", "hold"])
    df["regime"] = np.select([df.market > .05, df.market < -.05], ["bull", "bear"], "flat")
    df["event"] = (df.trough <= -.05).astype(int)
    return df


def split(df):
    train = df[df.end < "2019-01-01"]
    dev = df[(df.date >= "2019-01-01") & (df.end < "2020-02-20") & df["sample"]]
    test = df[(df.date >= "2020-02-20") & df["sample"]]
    assert train.end.max() < dev.date.min() and dev.end.max() < test.date.min()
    assert test.ticker.nunique() >= 30
    return train, dev.copy(), test.copy()


def scores(d, model):
    p = d[model]
    y = d.event
    alarm = p >= .5
    return dict(n=len(d), events=int(y.sum()), alarms=int(alarm.sum()),
                brier=float(((p-y)**2).mean()),
                recall=float(alarm[y == 1].mean()) if y.sum() else None,
                precision=float(y[alarm].mean()) if alarm.any() else None)


def stress(d, alarm, fee):
    # Existing holder sells next close, restores position on day five.
    sold = alarm & d.sellable.eq(True)
    trapped = sold & d.buyable.eq(False)
    completed = sold & ~trapped
    cash = (1+d.sale)*(1-fee)/(1+fee)-1
    net = cash.where(completed, d.hold)
    # Unfilled buybacks remain in cash: mark at horizon with sale cost only.
    net = net.mask(trapped, (1+d.sale)*(1-fee)-1)
    floor = np.minimum(0, np.minimum(net, d.sale.where(sold, d.trough)))
    loss = np.maximum(-floor-.05, 0)
    utility = net.mean() - loss.mean()
    return dict(utility=float(utility), excess_loss=float(loss.mean()), blocked_sale=int((alarm & ~sold).sum()), blocked_reentry=int(trapped.sum()),
                completed=int(completed.sum()), mean_marked_return=float(net.mean()),
                mean_hold=float(d.hold.mean()),
                worst_decile=float(net.quantile(.1)), roundtrip_mean=None if trapped.any() else float(net.mean()))


def run(panel):
    train, dev, test = split(dataset(panel))
    models = {
        "logistic": make_pipeline(StandardScaler(), LogisticRegression(max_iter=500)),
        "similar": make_pipeline(StandardScaler(), KNeighborsClassifier(n_neighbors=100)),
        "xgboost": XGBClassifier(n_estimators=80, max_depth=3, learning_rate=.05, n_jobs=2, random_state=42),
        "lightgbm": LGBMClassifier(n_estimators=80, num_leaves=8, learning_rate=.05,
                                    min_child_samples=200, random_state=42, n_jobs=2, verbosity=-1),
    }
    for d in (dev, test):
        d["base"] = train.event.mean()
        d["conditional"] = d.regime.map(train.groupby("regime").event.mean())
    for name, model in models.items():
        model.fit(train[FEATURES], train.event)
        for d in (dev, test):
            d[name] = model.predict_proba(d[FEATURES])[:, 1]
    names = ["base", "conditional", *models]
    validation = {k: scores(dev,k) for k in names}
    pick = min(models, key=lambda k: validation[k]["brier"])
    # Secondary policy search only on validation. Include buy-and-hold.
    grid = [(p, t) for p in (.2,.35,.5,1.1) for t in (.05,.08,.12,1.1)]
    def policy(d, p, t):
        return (d[pick]>=p) | ((d.drawdown<=-t) & (d.r20>0))
    chosen = max(grid, key=lambda pair: stress(dev, policy(dev,*pair), .005)["utility"])
    groups = {"all": test, **dict(list(test.groupby("regime")))}
    report = {g:{k:scores(d,k) for k in names} for g,d in groups.items()}
    # Cluster paired loss differences by calendar month, preserving cross-stock dependence.
    delta = (test[pick]-test.event)**2 - (test.base-test.event)**2
    blocks = delta.groupby(test.date.dt.to_period("M")).agg(["sum","count"]).to_numpy()
    boot = np.random.default_rng(42).choice(blocks, (5000,len(blocks)), axis=0).sum(axis=1)
    interval = np.quantile(boot[:,0]/boot[:,1], [.025,.975]).tolist()
    policies = {"optimized":policy(test,*chosen), "hold":test.event<0, "risk":test[pick]>=.5, "trailing":test.drawdown<=-.08,
                "combined":(test[pick]>=.5) | ((test.drawdown<=-.08)&(test.r20>0))}
    return dict(source=REV, policy=chosen, train=len(train), symbols=sorted(test.ticker.unique().tolist()),
                validation=validation, selected=pick, test=report, paired_interval=interval,
                stress={k:{str(f):stress(test,a,f) for f in (0,.005,.01)} for k,a in policies.items()},
                operational=False)


if __name__ == "__main__":
    print(json.dumps(run(load(sys.argv[1])), indent=2, allow_nan=False))
