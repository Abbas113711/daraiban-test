import test from "node:test";
import assert from "node:assert/strict";
import worker,{ instruments,poll,session } from "./worker.mjs";
const code="51617145873056483";
const auth="fake-test-token-not-a-real-credential-992";
const clock=Date.parse("2026-12-16T05:30:00Z");
function env(){
 let value;
 return { WATCHLIST_JSON:JSON.stringify([{symbol:"نماد آزمایشی",code}]),WATCH_TOKEN:auth,
   WATCH_KV:{get:()=>value,put:(_key,data)=>{value=JSON.parse(data)}} };
}
function q(patch={}) {
 return {closingPriceDaily:[{insCode:code,dEven:20261216,hEven:90000,pClosing:7610,pDrCotVal:7570,qTotTran5J:10000,...patch}]};
}
test("market clock uses Tehran, excludes Thursday and Friday and final fetch after 12:35",()=>{
 assert.equal(session(clock).eligible,true);
 assert.equal(session(Date.parse("2026-12-16T05:25:00Z")).eligible,false);
 assert.equal(session(Date.parse("2026-12-17T06:00:00Z")).eligible,false);
 assert.equal(session(Date.parse("2026-12-18T06:00:00Z")).eligible,false);
 assert.equal(session(Date.parse("2026-12-16T09:05:00Z")).eligible,true);
 assert.equal(session(Date.parse("2026-12-16T09:10:00Z")).eligible,false);
});
test("reject more than 10, ambiguous names, malformed code, and duplicates",()=>{
 const eleven=Array.from({length:11},(_,i)=>({code:String(100000+i),symbol:"S"+i}));
 assert.equal(instruments(JSON.stringify(eleven)),null);
 assert.equal(instruments(JSON.stringify([{symbol:"A",code},{symbol:"A",code:"1234567"}])),null);
 assert.equal(instruments(JSON.stringify([{symbol:"A",code:"https://bad"}])),null);
 assert.equal(instruments(JSON.stringify([{symbol:"A",code},{symbol:"B",code}])),null);
});
test("success, deduplication, and safe retention when source is stale or identity differs",async()=>{
 const e=env();let calls=0;
 const source=async url=>{
   assert.equal(url,"https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceDailyList/"+code+"/1");
   calls++;return Response.json(q());
 };
 assert.equal((await poll(e,clock,source)).status,"recorded");
 assert.equal(e.WATCH_KV.get().rows[0].quote.lastRial,7570);
 assert.equal((await poll(e,clock,source)).status,"already_checked");
 assert.equal(calls,1);
 await poll(e,clock+300000,source);
 assert.equal(e.WATCH_KV.get().rows[0].status,"unchanged");
 await poll(e,clock+600000,async()=>Response.json(q({dEven:20261215,pClosing:1234})));
 assert.equal(e.WATCH_KV.get().rows[0].quote.closingRial,7610);
 assert.equal(e.WATCH_KV.get().rows[0].status,"stale_session");
 await poll(e,clock+900000,async()=>Response.json(q({insCode:"0",pClosing:1234})));
 assert.equal(e.WATCH_KV.get().rows[0].status,"identity");
 assert.equal(e.WATCH_KV.get().rows[0].quote.closingRial,7610);
});
test("server Cron path records snapshot without any open page",async()=>{
 const e=env(); let result;
 worker.scheduled({scheduledTime:clock-300000},e,{waitUntil(p){result=p;}});
 assert.equal((await result).status,"outside_session");
 let original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json(q());
  worker.scheduled({scheduledTime:clock},e,{waitUntil(p){result=p;}});
  await result;
  assert.equal(e.WATCH_KV.get().rows[0].status,"verified");
 }finally{globalThis.fetch=original;}
});
test("private API denies anonymous, incorrect tokens, and writes",async()=>{
 const e=env();
 const get=authorization=>new Request("https://lab.invalid/api/watch",{headers:authorization?{authorization}:{}});
 assert.equal((await worker.fetch(get(),e)).status,401);
 assert.equal((await worker.fetch(get("Bearer incorrect"),e)).status,401);
 assert.equal((await worker.fetch(get("Bearer "+auth),e)).status,200);
 assert.equal((await worker.fetch(new Request("https://lab.invalid/api/watch",{method:"POST"}),e)).status,405);
 const ui=await worker.fetch(new Request("https://lab.invalid/"),e);
 assert.notEqual(ui.headers.get("Content-Security-Policy"),null);
 assert.ok(!(await ui.text()).includes(auth));
});
