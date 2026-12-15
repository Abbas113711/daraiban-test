import {writeFile} from 'node:fs/promises';
const base='https://cdn.tsetmc.com/api/ClosingPrice/';
async function get(path,key){
 const res=await fetch(base+path,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error('TSETMC HTTP '+res.status);
 const data=await res.json();
 if(!Array.isArray(data[key]))throw Error('Unexpected TSETMC response');
 return data[key];
}
export async function fetchHistory(code){
 if(typeof code!=='string'||!/^\d{10,20}$/.test(code))throw Error('Invalid instrument code');
 const rows=await get('GetClosingPriceDailyList/'+code+'/0','closingPriceDaily');
 if(!rows.length)throw Error('Empty history');
 const bars=rows.map(r=>{
 const d=String(r.dEven);
 if(!/^\d{8}$/.test(d)||!Number.isFinite(r.pClosing)||r.pClosing<=0||!Number.isFinite(r.qTotTran5J)||r.qTotTran5J<0)throw Error('Invalid history row');
 return {date:d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6),close:r.pClosing,volume:r.qTotTran5J};
 }).sort((a,b)=>a.date.localeCompare(b.date));
 if(bars.some((b,i)=>i&&b.date===bars[i-1].date))throw Error('Duplicate dates');
 await new Promise(r=>setTimeout(r,1000));
 const adjustments=await get('GetPriceAdjustList/'+code,'priceAdjust');
 return {source:'TSETMC',code,fetchedAt:new Date().toISOString(),status:'raw_unverified',bars,adjustments,warning:'Do not use for forecasting until corporate action adjustment is independently verified.'};
}
if(process.argv[2]&&process.argv[3]){
 const result=await fetchHistory(process.argv[2]);
 await writeFile(process.argv[3],JSON.stringify(result,null,2));
 console.log('Raw records:',result.bars.length);
}
