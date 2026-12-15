"""Exploratory historical direction benchmark; never consumed by the app."""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import log_loss
archive = Path(sys.argv[1])
if hashlib.sha256(archive.read_bytes()).hexdigest() != "355638de1622dcdb6542398d573d310d525a877de60adaf4f8027e5a349bb22e":
    raise SystemExit("Unexpected archive checksum")
data=pd.read_csv(archive,usecols=['Jalali_Date','Ticker','Adj Final','Volume','Value','Val_Buy_I','Val_Sell_I'])
assert not data.duplicated(['Jalali_Date','Ticker']).any()
def wide(k): return data.pivot(index='Jalali_Date',columns='Ticker',values=k).sort_index()
p=wide('Adj Final').where(lambda x:x>0)
v=wide('Volume').where(lambda x:x>0)
value=wide('Value').where(lambda x:x>0)
flow=((wide('Val_Buy_I')-wide('Val_Sell_I'))/value).clip(-1,1)
ret=p.pct_change(fill_method=None)
def retx(h): return p/p.shift(h)-1
def others(df):
 ok=df.notna().sum(axis=1).to_numpy()[:,None]-df.notna().to_numpy()
 vals=df.sum(axis=1).to_numpy()[:,None]-df.fillna(0).to_numpy()
 return pd.DataFrame(np.divide(vals,ok,out=np.full(vals.shape,np.nan),where=ok>=10),index=df.index,columns=df.columns)
breadth=others((ret>0).astype(float).where(ret.notna()))
market=others(ret)
sym=dict(r1=ret,r5=retx(5),r20=retx(20),vol=ret.rolling(20,min_periods=15).std(),relvol=np.log(v/v.rolling(20,min_periods=15).median()),flow=flow.rolling(5,min_periods=4).mean())
mkt=dict(breadth=breadth,breadth5=breadth.rolling(5,min_periods=4).mean(),mkt1=market,mkt5=market.rolling(5,min_periods=4).sum(),othersFlow=others(flow).rolling(5,min_periods=4).mean())
features=pd.DataFrame({k:m.stack() for k,m in (sym|mkt).items()}).dropna()
dates=p.index.to_series()
def probs(x,t):
 lp=np.log(np.clip(x,1e-10,1))/t
 exp=np.exp(lp-lp.max(axis=1,keepdims=True))
 return exp/exp.sum(axis=1,keepdims=True)
def brier(pr,y):return np.square(pr-np.eye(3)[y]).sum(axis=1)
out={}
# Fixed, out-of-sample cutoff; never presented as today's market.
snapshot_day = "1404-10-28"
snapshot = features.xs(snapshot_day, level="Jalali_Date").sort_index()
artifact = dict(version="archive-v1", asOf=snapshot_day, archiveEnd=str(p.index[-1]),
                featureNames=list(sym)+list(mkt), universe=int(p.shape[1]),
                rows=[dict(symbol=symbol, features=[float(x) for x in row])
                      for symbol,row in snapshot.iterrows()], horizons={})
for h in [1,3,5,10,20]:
 forward=p.shift(-h)/p-1
 target=pd.DataFrame(np.where(forward>0.01,2,np.where(forward<-.01,0,1)),index=p.index,columns=p.columns).where(forward.notna()).stack().rename('y')
 d=features.join(target,how='inner')
 day=d.index.get_level_values(0)
 end=dates.shift(-h).reindex(day).to_numpy()
 train=d[(day<'1402-01-01')&(end<'1402-01-01')]
 val=d[(day>='1402-01-01')&(day<'1403-01-01')&(end<'1403-01-01')]
 test=d[day>='1403-01-01']
 y=lambda q:q.y.to_numpy(dtype=int)
 scores={}
 prior=np.bincount(y(train),minlength=3)/len(train)
 scores['constant']=brier(np.tile(prior,(len(test),1)),y(test))
 for name,cols in [('symbol',list(sym)),('market_and_symbol',list(sym)+list(mkt))]:
  m=make_pipeline(StandardScaler(),LogisticRegression(C=0.3,max_iter=300))
  m.fit(train[cols],y(train))
  vpred=m.predict_proba(val[cols])
  t=min([0.6,0.8,1,1.25,1.5,2],key=lambda t:log_loss(y(val),probs(vpred,t)))
  scores[name]=brier(probs(m.predict_proba(test[cols]),t),y(test))
  if name=="market_and_symbol" and h in [1,3]:
   scaler,model=m.steps[0][1],m.steps[1][1]
   assert model.classes_.tolist()==[0,1,2]
   artifact["horizons"][h]=dict(mean=scaler.mean_.tolist(),scale=scaler.scale_.tolist(),
        coefficients=model.coef_.tolist(),intercept=model.intercept_.tolist(),temperature=t,
        reference=probs(m.predict_proba(snapshot[cols]),t)[0].tolist())
 groups=test.index.get_level_values(0).str.slice(0,7)
 months=pd.DataFrame(scores).groupby(groups).agg(['sum','size'])
 n=months[('constant','size')].to_numpy()
 delta=(months[('symbol','sum')]-months[('market_and_symbol','sum')]).to_numpy()
 rng=np.random.default_rng(20261215)
 ix=rng.integers(0,len(n),(5000,len(n)))
 ci=np.quantile(delta[ix].sum(axis=1)/n[ix].sum(axis=1),[.025,.975])
 out[h]={'train':len(train),'validation':len(val),'test':len(test),'months':len(n),'brier':{k:round(v.mean(),6) for k,v in scores.items()},'market_gain_vs_symbol_95_month_bootstrap':[round(float(x),6) for x in ci]}
print(json.dumps(out,indent=2))

if len(sys.argv) > 2:
    Path(sys.argv[2]).write_text(
        "const D26_DIRECTION_ARTIFACT = " + json.dumps(artifact, ensure_ascii=False, allow_nan=False, separators=(",",":")) + ";\n",
        encoding="utf8",
    )
