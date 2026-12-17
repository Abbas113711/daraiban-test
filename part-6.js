
/* v20: atomic canonical snapshot, compatible legacy import */
const V20='raw225_daraiban_v20_snapshot';
let dividends224=[];try{dividends224=JSON.parse(financeStorage.getItem(V20)||'{}').dividends||[];if(!Array.isArray(dividends224))dividends224=[]}catch(e){}
try{const d=JSON.parse(financeStorage.getItem(V20)||'null');if(d&&Array.isArray(d.rows)&&Array.isArray(d.transactions)){rows=d.rows;txs=d.transactions;logs=d.logs||[];sectionConfig=d.sectionConfig||sectionConfig}}catch(e){}
function convert24(items,fields){for(const x of items||[])for(const k of fields)if(x[k]!=null&&Number.isFinite(Number(x[k])))x[k]=Number(x[k])*10}
const prior24=JSON.parse(financeStorage.getItem(V20)||'null');
if(prior24?.version!==24){
 convert24(rows,['value','cost']);convert24(txs,['price','fee','realized','originalPrice','originalRealized']);convert24(dividends224,['base','amount']);
 for(const r of rows)if(['سهام','صندوق سهامی'].includes(r.group)&&Number(r.qty)>0)r.marketEligible=true;
 const hkey='raw225_daraiban_v22_performance';const h=JSON.parse(financeStorage.getItem(hkey)||'[]');for(const point of h)convert24(Object.values(point.data||{}),['value','cost','real']);financeStorage.setItem(hkey,JSON.stringify(h));
 const dkey='raw225_d21_daily_snapshots';const d=JSON.parse(financeStorage.getItem(dkey)||'[]');convert24(d,['value']);financeStorage.setItem(dkey,JSON.stringify(d));
 financeStorage.setItem(V20,JSON.stringify(snapshot()));
}
function snapshot(){return {version:24,dividends:dividends224,rows,transactions:txs,logs,sectionConfig,exportedAt:new Date().toISOString()}}
persist=function(){financeStorage.setItem(V20,JSON.stringify(snapshot()))};
saveTxs=function(){persist()};saveSections=function(){persist()};

const v20Listing=listing;listing=function(arr){return v20Listing(arr).replace(/(<div class="split small muted"><span>)([^<]*)(<\/span>)/g,(m)=>m)};
function metrics20(){let known=rows.filter(x=>x.cost!=null),unknown=rows.length-known.length,real=txs.filter(t=>t.type==='sell'&&t.realized!=null).reduce((a,t)=>a+Number(t.realized),0),missing=txs.filter(t=>t.type==='sell'&&t.realized==null).length;return `<div class="v20metrics"><div>بهای خرید موجود<b>${money(sum(known,'cost'))}</b></div><div>سود و زیان فعلی<b class="${color(pnl())}">${money(pnl())}</b><small>${fmt(unknown)} ردیف نامشخص</small></div><div>سود قطعی فروش (ثبت‌شده)<b class="${color(real)}">${money(real)}</b><small>${fmt(missing)} فروش نامشخص</small></div><div>تعداد معاملات<b>${fmt(txs.length)}</b></div></div>`}
const h20=home;home=function(){return h20()+metrics20()+`<section class="panel"><h3>قیمت بازار</h3><div class="note">سهام و صندوق‌های دارای نماد بورسی: دریافت قیمت پایانی با تأیید شما. طلا و نقره فیزیکی، رمزارز و سایر دارایی‌ها: ورود دستی قیمت هر واحد. اتصال زنده تضمین نشده است.</div><button class="btn" data-action-click="manualQuote20()">ثبت قیمت هر واحد</button></section>`};
function manualQuote20(){if(!rows.length)return alert('ابتدا دارایی ثبت کنید');quoteDialog(`<label class="field">دارایی<select id="mqrow">${rows.map((x,i)=>`<option value="${i}">${safe(x.account)} — ${safe(x.symbol)}</option>`).join('')}</select></label><label class="field">قیمت هر واحد به ریال<input id="mqprice" inputmode="decimal" data-grouped="1"></label><button class="btn" data-action-click="applyManual20()">پیش‌نمایش و ذخیره</button>`)}
function applyManual20(){let x=rows[Number(document.getElementById('mqrow').value)],p=readGrouped(document.getElementById('mqprice').value);if(!x||!Number.isFinite(p)||p<=0||!(Number(x.qty)>0))return alert('قیمت و تعداد باید مثبت باشند');let v=p*Number(x.qty);if(!Number.isFinite(v))return;if(!confirm('ارزش جدید: '+money(v)+'؛ تأیید؟'))return;let prior={...x};try{x.value=v;x.lastQuoteAt=new Date().toISOString();x.quoteSource='manual';log('ثبت دستی قیمت '+x.symbol);closeQuoteDialog();render()}catch(e){Object.assign(x,prior);alert('ذخیره ناموفق بود')}}
const a20=assets;assets=function(){return '<input class="search" placeholder="جست‌وجوی نماد یا حساب" data-action-input="search20(this.value)">'+a20()};function search20(q){document.querySelectorAll('#screen .panel .line').forEach(el=>el.hidden=!normSymbol(el.textContent).includes(normSymbol(q)))}
reset=function(){if(!confirm('تمام دارایی‌ها، معاملات و تاریخچه پاک شوند؟ ابتدا پشتیبان بگیرید.'))return;let prev=snapshot();try{rows=[];txs=[];logs=[];dividends224=[];persist();go('home')}catch(e){rows=prev.rows;txs=prev.transactions;logs=prev.logs;dividends224=prev.dividends||[];alert('پاک‌سازی ناموفق')}};
const r20=reports;reports=function(){return metrics20()+r20()};
