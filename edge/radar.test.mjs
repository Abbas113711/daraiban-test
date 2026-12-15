import {readFileSync} from "node:fs";
import {runInContext, createContext} from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
const files=Object.fromEntries(["quotes.js","risk.js","radar.js"].map(f=>[f,readFileSync(new URL("../"+f,import.meta.url),"utf8")]));
class El {
  constructor(tag,text=""){this.tag=tag;this.children=[];this.open=false;this.value="";this.files=[];this.textContent=text;this.classList={toggle(){}};}
  append(e){this.children.push(e)}
  after(e){this.sibling=e}
  replaceChildren(){this.children=[]}
  setAttribute(){}
  showModal(){this.open=true}
  close(){this.open=false;this.onclose?.()}
  querySelector(sel){if(sel==="small")return this.small??=new El("small");return this.byId?.[sel.slice(1)]}
  set innerHTML(s){this.byId=Object.fromEntries([...s.matchAll(/id="([^"]+)"/g)].map(([,k])=>[k,new El(k)]));}
  all(tag){return this.children.flatMap(c=>[...(c.tag===tag?[c]:[]),...c.all(tag)]);}
  get text(){return this.textContent+" "+this.children.map(c=>c.text).join(" ")}
}
async function run(mode){
 const hero=new El("hero"), screen=new El("screen"), nav=new El("nav"), body=new El("body");
 let stamp=+new Date("2026-12-15T15:00:00Z"), calls=0, tick;
 class Clock extends Date { constructor(...a){super(...(a.length?a:[stamp]));} static now(){return stamp;} }
 const rows=[{id:"a",symbol:"نمادآزمایشی",account:"سبد فرضی",group:"سهام",qty:100,cost:100000,value:150000}];
 rows.push({...rows[0],id:"b",account:"سبد دیگر"});
 const holdings=JSON.stringify(rows);
 const document={createElement:t=>new El(t),body,hidden:false,
  getElementById:k=>({screen,nav,market26:hero.sibling}[k]),
  querySelector:k=>k==="#screen .hero8"?hero:body.children[0].querySelector(k),
  querySelectorAll:()=>[]};
 const context=createContext({rows,document,window:{closePage8:()=>false},navigator:{onLine:true},
  Date:Clock, normSymbol:x=>String(x??"").trim(), MutationObserver:class{observe(){}},
  setInterval:f=>{tick=f},
  bridge:{hostedMarket:true,report:async()=>{throw Error("stub")},market:async()=>{
   if(++calls>1&&mode==="failed")throw Error("offline");
   return [{insCode:"1234567",lva:"نمادآزمایشی",pcl:1500,py:1400,dEven:calls>1&&mode==="stale"?20261214:20261215}];
  }}
 });
 for (const f of ["quotes.js","risk.js","radar.js"]) runInContext(files[f],context,{filename:f});
 const panel=body.children[0], el=(id)=>panel.querySelector("#"+id);
 const settle=()=>new Promise(setImmediate);
 hero.sibling.onclick(); await settle();
 assert.match(el("feed26").textContent,/پایانی بورس/);
 const form=()=>el("positions26").all("details")[0], inputs=()=>form().all("input");
 form().open=true;
 ["۲۲۰","۱۲","۱"].forEach((v,i)=>{const e=inputs()[i];e.value=v;e.oninput()});
 assert.match(form().text,/۴٬۸۵۰/);
 const before=inputs().map(x=>x.value);
 const otherForm=()=>el("positions26").all("details")[1];
 assert.equal(otherForm().all("input")[0].value,"150");
 rows[0]={...rows[0]};
 stamp+=301000;tick();await settle();
 assert.equal(calls,2);
 const after=inputs().map(x=>x.value), expanded=form().open, status=el("feed26").textContent;
 assert.deepEqual(after,before);assert.equal(expanded,true);
 assert.equal(otherForm().open,false);
 assert.equal(otherForm().all("input")[0].value,"150");
 assert.match(status,{success:/پایانی بورس/,failed:/اینترنت دستگاه قطع است/,stale:/قیمت امروز موجود نیست/}[mode]);
 assert.equal(JSON.stringify(rows),holdings);
 el("dismiss26").onclick();
 hero.sibling.onclick();
 await settle();
 assert.equal(form().open,false);
 assert.deepEqual(inputs().map(x=>x.value),["150","8","0.5"]);
}
for(const mode of ["success","failed","stale"])
 test("radar keeps each holding draft until close: "+mode,()=>run(mode));
