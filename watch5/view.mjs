export const script=`
"use strict";
let token="";
const el=id=>document.getElementById(id);
const number=new Intl.NumberFormat("fa-IR");
const tehran=new Intl.DateTimeFormat("fa-IR",{timeZone:"Asia/Tehran",dateStyle:"short",timeStyle:"short"});
const labels={verified:"رکورد تأییدشدهٔ جلسه",unchanged:"از بررسی قبل تغییر نکرده",stale_session:"دادهٔ جلسهٔ امروز نیامده",feed_unavailable:"دریافت ناموفق",identity:"شناسه تأیید نشد",incomplete:"دادهٔ ناقص",bad_source:"پاسخ نامعتبر",out_of_order:"رکورد قدیمی‌تر دریافت شد"};
const line=(parent,tag,value)=>{const x=document.createElement(tag);x.textContent=value;parent.append(x);return x;};
let busy=false;
async function read(){
 if(!token || busy)return;
 busy=true;
 try{
  const r=await fetch("/api/watch",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  if(r.status===401){token="";el("rows").replaceChildren();el("status").textContent="کلید معتبر نیست.";return;}
  if(!r.ok){el("status").textContent="دیدبان هنوز تنظیم نشده یا در دسترس نیست.";return;}
  const d=await r.json();
  el("rows").replaceChildren();
  if(!d.snapshot){el("status").textContent="هنوز داده‌ای ثبت نشده است.";return;}
  el("status").textContent="آخرین بررسی: "+tehran.format(new Date(d.snapshot.lastPollAt))+
    (d.delayed?" · پایش عقب افتاده":"")+(d.marketWindow?"":" · خارج از بازهٔ پایش");
  for(const row of d.snapshot.rows){
    const card=line(el("rows"),"article","");
    line(card,"strong",row.symbol);
    line(card,"small",labels[row.status]??"نامشخص");
    if(row.quote){
      line(card,"small","تاریخ داده: "+row.quote.sessionDate.replace(/^(....)(..)(..)$/, "$1/$2/$3")+" میلادی · زمان معامله "+row.quote.tradeTime+" تهران");
      line(card,"div","آخرین معامله: "+number.format(row.quote.lastRial)+" ریال");
      line(card,"small","قیمت پایانی: "+number.format(row.quote.closingRial)+" ریال · حجم: "+number.format(row.quote.volume));
    }
  }
 }catch{el("status").textContent="ارتباط با دیدبان قطع است؛ اعداد نمایش‌داده‌شده به‌روزرسانی نشده‌اند.";}
 finally{busy=false;}
}
el("gate").addEventListener("submit",e=>{e.preventDefault();token=el("token").value;el("token").value="";read();});
setInterval(()=>{if(!document.hidden)read();},60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)read();});`;
