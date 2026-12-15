
/* v19.2: quick transaction entry from add form and dashboard */
function quickTrade(kind){
 const candidates=rows.filter(x=>String(x.symbol||'').trim() && (kind==='buy'||Number(x.qty)>0));
 if(!candidates.length){alert(kind==='buy'?'ابتدا یک دارایی آزمایشی ثبت کنید؛ سپس خریدهای بعدی را به آن اضافه کنید.':'برای فروش، ابتدا دارایی با موجودی مثبت ثبت کنید.');return;}
 const existing=document.getElementById('quick-trade-modal');if(existing)existing.remove();
 const modal=document.createElement('div');modal.id='quick-trade-modal';modal.dir='rtl';modal.style.cssText='position:fixed;inset:0;background:#000c;z-index:110;display:flex;align-items:center;justify-content:center;padding:12px';
 modal.innerHTML=`<div class="panel" style="width:min(540px,100%);max-height:85vh;overflow:auto"><div class="split"><h3>${kind==='buy'?'خرید جدید':'فروش دارایی'}</h3><button class="btn secondary" type="button" data-action-click="document.getElementById('quick-trade-modal').remove()">بستن ×</button></div><p class="note">دارایی و حساب موردنظر را انتخاب کنید؛ معامله به موجودی همان ردیف اضافه یا از آن کم می‌شود.</p><label class="field">انتخاب دارایی<select id="quick-asset">${candidates.map(x=>`<option value="${safe(x.id)}">${safe(x.account)} — ${safe(x.symbol)} (${qtyFmt(x.qty)} ${safe(x.unit||'واحد')})</option>`).join('')}</select></label><div class="actions"><button class="btn" type="button" id="quick-next">ادامه ثبت ${kind==='buy'?'خرید':'فروش'}</button></div></div>`;
 document.body.appendChild(modal);
 document.getElementById('quick-next').onclick=()=>{const id=document.getElementById('quick-asset').value;modal.remove();tradeForm(id,kind)};
}
const v192Form=form;
form=function(){let html=v192Form();if(editId)return html;return html.replace('<h2>افزودن دارایی</h2>','<h2>افزودن دارایی</h2><div class="actions" style="margin:12px 0"><button class="btn" type="button" data-action-click="quickTrade(&quot;buy&quot;)">＋ خرید جدید</button><button class="btn secondary" type="button" data-action-click="quickTrade(&quot;sell&quot;)">− فروش</button></div>')};
const v192Home=home;
home=function(){return '<section class="panel"><h3 class="subhead">ثبت سریع معامله</h3><div class="actions"><button class="btn" data-action-click="quickTrade(&quot;buy&quot;)">＋ خرید</button><button class="btn secondary" data-action-click="quickTrade(&quot;sell&quot;)">− فروش</button><button class="btn secondary" data-action-click="openForm()">افزودن دارایی جدید</button></div></section>'+v192Home()};
