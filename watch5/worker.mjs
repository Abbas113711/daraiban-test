import { page } from "./page.mjs";
import { script } from "./view.mjs";
const SLOT = "last-watch-poll-v1";
const SOURCE = "https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceDailyList/";
const FIVE = 300_000;
const LIMIT = 10;
const HEAD = {
  "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer", "X-Robots-Tag":"noindex, nofollow",
};
const json = (body,status=200) => Response.json(body,{status,headers:HEAD});
const fmt = new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Tehran",weekday:"short",
  year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function session(at) {
  const d=Object.fromEntries(fmt.formatToParts(at).map(({type,value})=>[type,value]));
  const minute=+d.hour*60 + +d.minute;
  return { date:d.year+d.month+d.day, eligible:["Sat","Sun","Mon","Tue","Wed"].includes(d.weekday)
    && minute>=540 && minute<=755 };
}
export function instruments(text) {
  let rows;
  try { rows=JSON.parse(text); } catch { return null; }
  if (!Array.isArray(rows) || rows.length===0 || rows.length>LIMIT) return null;
  const seen=new Set(), symbols=new Set();
  for(const row of rows) {
    if (!row || typeof row.code!=="string" || !/^[1-9][0-9]{5,19}$/.test(row.code) ||
        typeof row.symbol!=="string" || !row.symbol.trim() || row.symbol.length>40 ||
        /[<>\u0000-\u001f]/.test(row.symbol) || seen.has(row.code) || symbols.has(row.symbol.trim())) return null;
    seen.add(row.code); symbols.add(row.symbol.trim());
  }
  return rows.map(({code,symbol})=>({code,symbol:symbol.trim()}));
}
function validatedQuote(data, code, day) {
  if (!Array.isArray(data?.closingPriceDaily) || data.closingPriceDaily.length!==1) throw Error("bad_source");
  const q=data.closingPriceDaily[0];
  if (!q || typeof q.insCode!=="string" || q.insCode!==code) throw Error("identity");
  if (String(q.dEven)!==day) throw Error("stale_session");
  if (![q.pClosing,q.pDrCotVal,q.qTotTran5J].every(x=>Number.isFinite(x)&&x>0)) throw Error("incomplete");
  const h=Number(q.hEven);
  if (!Number.isInteger(h)||h<0|| h>235959 || Math.floor(h%10000/100)>59 || h%100>59)
    throw Error("incomplete");
  const rawTime=String(h).padStart(6,"0");
  if (h===0) throw Error("incomplete");
  return { sessionDate:day, tradeTime:rawTime.replace(/^(..)(..)(..)$/,"$1:$2:$3"),
    closingRial:q.pClosing,lastRial:q.pDrCotVal,volume:q.qTotTran5J };
}
async function requestQuote(code, day, send) {
  const r=await send(SOURCE+code+"/1",{headers:{Accept:"application/json",
    "User-Agent":"DaraiBan private watchlist (read-only)"},redirect:"error",cache:"no-store",
    signal:AbortSignal.timeout(7500)});
  if (!r.ok) throw Error("feed_unavailable");
  const body=await r.text();
  if (body.length>65536) throw Error("bad_source");
  let data;
  try { data=JSON.parse(body); } catch { throw Error("bad_source"); }
  return validatedQuote(data,code,day);
}
export async function poll(env, when=Date.now(), send=fetch) {
  const config=instruments(env.WATCHLIST_JSON);
  if (!config || !env.WATCH_KV) return {status:"unconfigured"};
  const current=session(when);
  if (!current.eligible) return {status:"outside_session"};
  const prior=await env.WATCH_KV.get(SLOT,"json");
  const tick=Math.floor(when/FIVE);
  if (prior?.tick>=tick) return {status:"already_checked"};
  const old=new Map((prior?.rows??[]).map(row=>[row.code,row]));
  const checkedAt=new Date(when).toISOString();
  const check=async ({code,symbol}) => {
    const before=old.get(code);
    try {
      const quote=await requestQuote(code,current.date,send);
      if(before?.quote?.sessionDate===quote.sessionDate && before.quote.tradeTime>quote.tradeTime)
        throw Error("out_of_order");
      const unchanged=before?.quote?.sessionDate===quote.sessionDate &&
        before.quote.tradeTime===quote.tradeTime && before.quote.lastRial===quote.lastRial &&
        before.quote.closingRial===quote.closingRial && before.quote.volume===quote.volume;
      return {code,symbol,quote,status:unchanged?"unchanged":"verified", lastVerifiedAt:checkedAt};
    } catch (e) {
      const known=["stale_session","identity","incomplete","bad_source","out_of_order"].includes(e?.message);
      return {code,symbol,quote:before?.quote??null,status:known?e.message:"feed_unavailable",
        lastVerifiedAt:before?.lastVerifiedAt??null};
    }
  };
  const rows=[];
  for(let i=0;i<config.length;i+=3) rows.push(...await Promise.all(config.slice(i,i+3).map(check)));
  await env.WATCH_KV.put(SLOT,JSON.stringify({tick,sessionDate:current.date,lastPollAt:checkedAt,rows}));
  return {status:"recorded",count:rows.length};
}
async function authorized(request,secret) {
  if(typeof secret!=="string" || secret.length<32 || secret.length>256) return false;
  const v=request.headers.get("authorization")??"";
  if(!v.startsWith("Bearer ") || v.length>263) return false;
  const enc=new TextEncoder();
  const hashed=async x=>new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(x)));
  const [a,b]=await Promise.all([hashed(v.slice(7)),hashed(secret)]);
  return a.reduce((acc,x,i)=>acc|(x^b[i]),0)===0;
}
export default {
  scheduled(event,env,ctx){ ctx.waitUntil(poll(env,event.scheduledTime)); },
  async fetch(request,env){
    const path=new URL(request.url).pathname;
    if(request.method!=="GET")return json({status:"method_not_allowed"},405);
    if(path==="/")return new Response(page,{headers:{...HEAD,"Content-Type":"text/html; charset=utf-8",
      "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
    if(path==="/view.js")return new Response(script,{headers:{...HEAD,"Content-Type":"text/javascript; charset=utf-8"}});
    if(path!=="/api/watch")return json({status:"not_found"},404);
    if(!await authorized(request,env.WATCH_TOKEN))return json({status:"unauthorized"},401);
    if(!env.WATCH_KV || !instruments(env.WATCHLIST_JSON))return json({status:"unconfigured"},503);
    const snapshot=await env.WATCH_KV.get(SLOT,"json");
    const now=Date.now(), market=session(now);
    const late=!!snapshot && market.eligible &&
      (snapshot.sessionDate!==market.date || now-Date.parse(snapshot.lastPollAt)>2*FIVE+60_000);
    return json({status:snapshot?"snapshot":"pending",snapshot:snapshot??null,
      marketWindow:market.eligible, delayed:late});
  }
};
