// Research prototype: daily adjusted close and volume, oldest first.
// No live signals; validate on independent chronological test data before deployment.
export function analyzePatterns(bars, {window=20,horizon=5,neighbors=30,threshold=0.03}={}) {
 if (![window,horizon,neighbors].every(x=>Number.isInteger(x)&&x>0)||!Number.isFinite(threshold)||threshold<=0) throw Error("Invalid settings");
 if (!Array.isArray(bars)||bars.some((b,i)=>!Number.isFinite(b.close)||b.close<=0||!Number.isFinite(b.volume)||b.volume<0||!Number.isFinite(Date.parse(b.date))||(i&&Date.parse(b.date)<=Date.parse(bars[i-1].date)))) throw Error("Invalid chronological adjusted data");
 const n=bars.length;
 if(n<window*2+horizon+1)return {status:"insufficient_data"};
 function features(end){
 const slice=bars.slice(end-window,end+1);
 const avg=slice.reduce((s,b)=>s+b.volume,0)/slice.length;
 return slice.slice(1).flatMap((b,i)=>[Math.log(b.close/slice[i].close)*10,avg?Math.log1p(b.volume/avg):0]);
 }
 const target=features(n-1), candidates=[];
 for(let i=window;i+horizon<n-1-window;i++){
 const f=features(i);
 const distance=Math.sqrt(f.reduce((s,x,j)=>s+(x-target[j])**2,0)/f.length);
 candidates.push({i,distance,date:bars[i].date,forwardReturn:bars[i+horizon].close/bars[i].close-1});
 }
 candidates.sort((a,b)=>a.distance-b.distance);
 const selected=[];
 for(const c of candidates){if(selected.every(s=>Math.abs(s.i-c.i)>window+horizon))selected.push(c);if(selected.length>=neighbors)break;}
 if(selected.length<10)return {status:"insufficient_matches",count:selected.length};
 const count=selected.length,up=selected.filter(x=>x.forwardReturn>=threshold).length,down=selected.filter(x=>x.forwardReturn<=-threshold).length;
 return {status:"research_only",horizon,threshold,count,historicalFrequency:{up:up/count,down:down/count,neutral:(count-up-down)/count},matches:selected,warning:"Historical frequencies are not calibrated forecast probabilities."};
}
