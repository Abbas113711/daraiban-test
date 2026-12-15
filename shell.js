import { changeVaultPassword, createVault, encode, openState, parseVault, random, sealState, unlockVault } from './vault.js';

import { legacyState } from './legacy.js';

const $ = id => document.getElementById(id);
const slot = 'daraiban.v24.test.encrypted';
let inactivity = 300000, away5 = 60000;
let record, binding, activated, key, state, frame, release, timer, save;
let revision = 0, persisted = 0, failures = 0;
let flushQueued = false;
let transitioning = false, locking = false, selected, prepared, sharing = false;
let generation = 0;
let hiddenAt = 0, hiddenTimer, lastPage = null;

function message(text) {
  $('status').textContent = $('settings').open ? '' : text;
  $('settings-status').textContent = $('settings').open ? text : '';
}
function readDevice() {
  const saved = localStorage.getItem(slot);
  record = saved ? parseVault(saved) : undefined;
  binding = undefined;
  activated = Boolean(localStorage.getItem('ak.license.code'));
}
function storeRecord(next, nextBinding) {
  localStorage.setItem(slot, JSON.stringify({ ...next, passkey: nextBinding }));
  record = next;
  binding = nextBinding;
}
function configureGate() {

  const restore = Boolean(selected);
  $('code-label').hidden = true;
  $('code').required = false;
  $('confirm-label').hidden = Boolean(record) || restore;
  $('confirmation').required = !record && !restore; $('password').inputMode=restore?'text':'numeric'; $('confirmation').inputMode='numeric';
  $('restore-label').hidden = Boolean(record) && !restore;
  $('cancel-restore').hidden = !restore;
  $('submit').hidden = Boolean(record) && !restore;
  $('submit').textContent = restore ? 'بازیابی پشتیبان' : record ? 'باز کردن گاوصندوق' : 'ساخت گاوصندوق آزمایشی';
  $('gate-hint').textContent = restore ? 'برای JSON قدیمی رمز گاوصندوق فعلی (یا رمز جدید ۴ تا ۱۴ رقم انگلیسی)؛ برای پشتیبان رمزنگاری‌شده رمز زمان تهیه را وارد کنید.' : record ? '' : 'رمز ۴ تا ۱۴ رقمی انتخاب کنید؛ برای امنیت بیشتر حداقل ۸ رقم تصادفی توصیه می‌شود.';
}
function activity() {
  if (!key || locking) return;
  clearTimeout(timer);
  if (sharing) return;
  timer = setTimeout(() => void lock('برنامه پس از بی‌کاری قفل شد.'), inactivity);
}

function flush() {
  if (save) return save;
  if (!key || persisted === revision) return Promise.resolve();
  save = (async () => {
    while (persisted !== revision) {
      const current = revision;
      const cipher = await sealState(key, state);
      storeRecord({ ...record, state: cipher }, binding);
      persisted = current;
    }
  })().finally(() => { save = undefined; });
  return save;
}

function acquire() {
  if (!navigator.locks) throw new Error('این مرورگر قفل انحصاری گاوصندوق را پشتیبانی نمی‌کند.');
  return new Promise((resolve, reject) => {
    navigator.locks.request(slot, { ifAvailable: true }, lock => {
      if (!lock) return reject(new Error('گاوصندوق در پنجرهٔ دیگری باز است.'));
      return new Promise(unlock => { release = unlock; resolve(); });
    }).catch(reject);
  });
}

function clearSession() {
  key = state = prepared = undefined;
  release?.();
  release = undefined;
}

async function lock(reason = 'گاوصندوق قفل شد.') {
  generation++;
  if (!key || locking) return;
  locking = true;
  clearTimeout(timer);
  try { lastPage = frame?.contentWindow?.getPortfolioPage?.() || lastPage; } catch {}
  frame?.remove();
  frame = undefined;
  $('settings').close();
  $('workspace').hidden = true;
  $('password').value = '';
  $('confirmation').value = '';
  $('code').value = '';
  prepared = undefined;
  try {
    await flush();
    message(reason);
  } catch {
    message('آخرین تغییرات روی دستگاه ذخیره نشدند. فضای ذخیره‌سازی دستگاه را بررسی کنید.');
  } finally {
    clearSession();
    locking = false;
    configureGate();
    $('gate').hidden = false;
  }
}

function enter(sessionKey, data) {
  key = sessionKey;
  state = data;
  revision = persisted = 0;
  $('gate').hidden = true;
  $('workspace').hidden = false;
  frame = document.createElement('iframe');
  frame.title = 'دارایی‌ها و امکانات مالی';
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-modals allow-forms');
  frame.src = './portfolio.html?r=25.8.6-ai'; frame.addEventListener("load",applyTheme10);
  $('portfolio').replaceChildren(frame);
  activity();
}

async function authenticate(auto = false) {
  if (transitioning || key || locking) return;
  transitioning = true;
  const started = generation;
  const password = $('password').value;
  const enteredCode8 = $('code').value.trim().toUpperCase();
  if (!auto) $('password').value = '';
  let owns = false;
  try {

    await acquire();
    owns = true;
    readDevice();
    let next = record;
    let sessionKey, data;
    if (selected) {
      if (selected.size > 24 * 1024 * 1024) throw new Error('فایل پشتیبان بزرگ‌تر از حد مجاز است.');
      const raw = await selected.text();
      const parsed = JSON.parse(raw);
      if (parsed.format === 'daraiban-secure-v23') {
        next = parseVault(raw);
        sessionKey = await unlockVault(next, password);
        data = await openState(sessionKey, next.state);
      } else {
        data = parsed.format === 'daraiban-readable-backup-v25' ? validatePlain25(parsed) : legacyState(parsed);
        if (record) { sessionKey = await unlockVault(record, password); next = {...record}; }
        else { if (!strong11(password)) throw new Error('برای گاوصندوق جدید رمز ۴ تا ۱۴ رقم انگلیسی وارد کنید.'); const created = await createVault(password); sessionKey = created.key; next = created.record; }
        next = {...next, state: await sealState(sessionKey, data)};
      }
      if (record && !confirm('اطلاعات فعلی با محتوای پشتیبان جایگزین شود؟')) return;
    } else if (record) {
      sessionKey = await unlockVault(record, password);
      data = await openState(sessionKey, record.state);
    } else {
      if (!strong11(password) || password !== $('confirmation').value) {
        throw new Error('رمز باید ۴ تا ۱۴ رقم انگلیسی باشد و با تکرار آن یکسان باشد.');
      }
      const created = await createVault(password);
      next = created.record;
      sessionKey = created.key;
      data = Object.create(null);
    }
    storeRecord(next, undefined);
    failures = 0;
    selected = undefined;
    $('recovery').value = '';
    $('code').value = '';
    if (started !== generation || document.hidden) return;
    $('password').value = '';
    enter(sessionKey, data);

    void navigator.storage?.persist?.().catch(() => {});
    message('');
  } catch (error) {
    failures++;
    await new Promise(resolve => setTimeout(resolve, Math.min(3000, 250 * failures)));
    message(error instanceof DOMException || error instanceof SyntaxError
      ? 'بازکردن ممکن نشد. رمز عبور، فایل یا کلید عبور دستگاه را بررسی کنید.'
      : error.message);
  } finally {
    $('confirmation').value = '';
    if (owns && !key) clearSession();
    transitioning = false;
    configureGate();
  }
}

const hostedMarket = true;
const marketURL = 'https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&paperTypes%5B0%5D=1&showTraded=false&withBestLimits=false';
async function marketRequest(route, upstream, parse) {
  if (!navigator.onLine) throw Error('offline');
  const failures = [];
  for (const url of hostedMarket ? [route, upstream] : [upstream]) {
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(), 15000);
    try {
      const response = await fetch(url,{credentials:'omit',cache:'no-store',signal:controller.signal,referrerPolicy:'no-referrer',redirect:'error'});
      if (!response.ok) {failures.push('HTTP '+response.status);continue}
      const data = await response.json();
      const parsed = parse(data);
      if (parsed) return parsed;
      failures.push('قالب نامعتبر');
    } catch (error) {
      failures.push(controller.signal.aborted?'اتمام مهلت':error.name==='SyntaxError'?'پاسخ غیر JSON':'خطای شبکه یا محدودیت مرورگر');
    } finally {clearTimeout(timer)}
  }
  throw Error((hostedMarket?'سرور: ':'')+failures.join(' · مستقیم: '));
}
async function publicQuote(path) {
  if (!/^(Instrument\/GetInstrumentSearch\/[^/?#]+|ClosingPrice\/GetClosingPriceInfo\/\d{1,20})$/.test(path)) throw Error('درخواست نامعتبر');
  return marketRequest('/api/quote/'+path,'https://cdn.tsetmc.com/api/'+path,
    data=>(path.startsWith('Instrument/')?Array.isArray(data?.instrumentSearch):data?.closingPriceInfo)?data:null);
}
async function publicMarket() {
  return marketRequest('/api/market',marketURL,payload=>{
    const rows=Array.isArray(payload)?payload:payload?.marketwatch??payload?.marketWatch;
    if(!Array.isArray(rows))return null;
    const data=rows.filter(x=>x&&typeof x.lVal18AFC==='string').map(x=>({...x,insCode:String(x.insCode),pClosing:Number(x.pClosing??x.pc)})).filter(x=>/^\d{1,20}$/.test(x.insCode)&&x.lVal18AFC&&Number.isFinite(x.pClosing)&&x.pClosing>0);
    return data.length?data:null;
  });
}

async function prepareBackup() {
  if (!key || locking) return;
  const started = generation;
  await flush();
  if (!key || started !== generation) return;
  prepared = new File([JSON.stringify({format:'daraiban-readable-backup-v25',version:25,exportedAt:new Date().toISOString(),state, readable:Object.fromEntries(Object.entries(state).map(([k,v])=>{try{return [k,JSON.parse(v)]}catch{return [k,v]}}))},null,2)], 'DARAIBAN-AK-V25-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json', { type: 'application/json' });
  $('download').hidden = false;
  $('save-as').hidden = typeof window.showSaveFilePicker !== 'function';
  $('save-folder').hidden = typeof window.showDirectoryPicker !== 'function';
  $('share').hidden = !navigator.canShare?.({ files: [prepared] });
  message('فایل بدون رمز آماده است.');
}
function settings() {
  if (!key || $('settings').open) return;
  $('download').hidden = !prepared;
  $('save-as').hidden = !prepared || typeof window.showSaveFilePicker !== 'function';
  $('save-folder').hidden = !prepared || typeof window.showDirectoryPicker !== 'function';
  $('share').hidden = !prepared || !navigator.canShare?.({ files: [prepared] });
  $('settings-status').textContent = localStorage.getItem('daraiban.backup.last') ? 'آخرین ذخیره موفق: '+new Date(localStorage.getItem('daraiban.backup.last')).toLocaleString('fa-IR-u-nu-latn') : ''; $('save-folder').hidden=typeof window.showDirectoryPicker!=='function';
  for(const p of document.querySelectorAll('#settings .security-card'))p.hidden=true; $('settings').showModal(); void folderLabel6();
}
function report(error) { message(error.message); }

Object.defineProperty(window, 'openPortfolio', { value(requester) {
  if (!key || locking || !frame || requester !== frame.contentWindow) return null;
  const currentGeneration = generation;
  const active = () => key && !locking && generation === currentGeneration && requester === frame?.contentWindow;
  return Object.freeze({
    read: name => active() ? state[name] ?? null : null,
    write(name, value) {
      if (!active() || !/^raw225_[a-zA-Z0-9_]+$/.test(name)) throw new Error('Vault locked');
      if (value === null) delete state[name];
      else state[name] = value;
      revision++;
      if (flushQueued) return;
      flushQueued = true;
      queueMicrotask(() => {
        flushQueued = false;
        flush().catch(() => message('ذخیرهٔ رمزنگاری‌شده ناموفق بود.'));
      });
    },
    activity() { if (active()) activity(); },
    resume() { return active() ? lastPage : null; },
    quote(path) { if (!active()) throw new Error('مجوز آنلاین معتبر نیست'); return publicQuote(path); },
    async report(name) {
      if (!active() || !["results","recent"].includes(name)) throw Error("Unavailable");
      const response=await fetch("./ai/"+name+".json");
      if(!response.ok||!active()) throw Error("Unavailable");
      return response.json();
    },
    hostedMarket,
    openFeed() { if(active()) window.open(marketURL, '_blank', 'noopener,noreferrer'); },
    market() {
      if (!active()) throw new Error('مجوز آنلاین معتبر نیست');
      return publicMarket();
    },
    async permission7() { if(!active())return; await sound8(true);  try { const p=await Notification.requestPermission(); alert(p==='granted'?'مجوز اعلان فعال شد':'مجوز اعلان داده نشد'); } catch { alert('اعلان گوشی در این مرورگر در دسترس نیست'); } },
    testSound8() { if(active()) void sound8(true); },
    notify7(msg) { if(!active())return; void sound8(); try { navigator.vibrate?.([200,100,200]); if(typeof Notification!=='undefined'&&Notification.permission==='granted') navigator.serviceWorker.getRegistration().then(r=>r?.showNotification('دارایی‌بان AK',{body:msg,icon:'/icon-192.png'})).catch(()=>{}); } catch {} toast8(msg); },
    security() { if(active()) settings(); },
    instagram() { if(active()) window.open("https://www.instagram.com/daraiban.ak/", "_blank", "noopener,noreferrer"); },
    backup() {
      if (!active()) return;
      settings();
      },
    backupNow() { if(active()){settings(); $('backup-panel').hidden=false;} },
    restore(file) {
      if (!active()) return;
      selected = file;
      void lock('برای بازیابی، رمز پشتیبان را وارد کنید.');
    }
  });
}});

let autoTimer84;
function scheduleAuto84(){
 clearTimeout(autoTimer84);
 if(!record||selected||key||locking)return;
 const candidate=$('password').value;
 if(!/^\d{4,14}$/.test(candidate))return;
 autoTimer84=setTimeout(function retry(){
  if($('password').value!==candidate||!record||selected||key||locking)return;
  if(transitioning){autoTimer84=setTimeout(retry,250);return;}
  void authenticate(true);
 },700);
}
$('password').addEventListener('input',scheduleAuto84);
$('access').addEventListener('submit', event => { event.preventDefault(); clearTimeout(autoTimer84); void authenticate(); });
$('recovery').addEventListener('change', () => { selected = $('recovery').files[0]; configureGate(); });
$('cancel-restore').onclick = () => {
  selected = undefined;
  $('recovery').value = '';
  configureGate();
};
$('replace-backup').onchange = async event => {
 const file=event.target.files[0];event.target.value='';if(!file||!key)return;
 try{if(file.size>24*1024*1024)throw new Error('فایل بیش از حد بزرگ است.');const raw=await file.text();const parsed=JSON.parse(raw);let data;
 if(parsed.format==='daraiban-secure-v23'){const pw=prompt('رمز زمان تهیه پشتیبان قدیمی را وارد کنید');if(pw===null)return;const old=parseVault(raw);data=await openState(await unlockVault(old,pw),old.state);}else data=parsed.format==='daraiban-readable-backup-v25'?validatePlain25(parsed):legacyState(parsed);
 if(!key||!confirm('اطلاعات فعلی با پشتیبان جایگزین شود؟'))return;await flush();const cipher=await sealState(key,data);storeRecord({...record,state:cipher},binding);state=data;revision=persisted=0;lastPage=null;frame?.remove();frame=undefined;$('settings').close();enter(key,data);message('بازیابی موفق بود.');
 }catch(e){message('بازیابی انجام نشد؛ اطلاعات فعلی حفظ شد. '+e.message);}
};
$('lock').onclick = () => void lock();

$('close').onclick = () => $('settings').close();
$('settings').addEventListener('close',()=> $('workspace').classList.remove('security-open'));
$('prepare').onclick = () => void oneBackup8();
$('download').onclick = () => {
  if (!prepared) return;
  const url = URL.createObjectURL(prepared);
  const a = document.createElement('a');
  a.href = url;
  a.download = prepared.name;
  document.body.append(a); a.click(); a.remove();
  message('درخواست دانلود ارسال شد. فایل را در Downloads بررسی کنید: '+prepared.name);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};
$('share').onclick = async () => {
  if (!prepared || sharing) return;
  sharing = true; clearTimeout(timer); clearTimeout(hiddenTimer);
  try { await navigator.share({ files: [prepared] }); }
  catch (error) { if (error.name !== 'AbortError') message('اشتراک‌گذاری در دسترس نیست. فایل را دانلود کنید.'); }
  finally { endFileOperation(); }
};
function endFileOperation() {
  sharing = false; hiddenAt = 0; clearTimeout(hiddenTimer);
  if (document.hidden && key) { hiddenAt = Date.now(); hiddenTimer = setTimeout(() => { if (document.hidden && key) void lock(); }, away5); }
  else activity();
}
async function saveToPath(folder) {
  if (!prepared || sharing || !key) return;
  const file = prepared;
  sharing = true; clearTimeout(timer); clearTimeout(hiddenTimer);
  try {
    let handle;
    if (folder) {
      const root = await window.showDirectoryPicker({mode:'readwrite'}); await folderStore8(root);
      handle = await root.getFileHandle(file.name, {create:true});
    } else {
      handle = await window.showSaveFilePicker({suggestedName:file.name});
    }
    const writer = await handle.createWritable();
    await writer.write(file); await writer.close();
    localStorage.setItem('daraiban.backup.last',new Date().toISOString()); message('پشتیبان با موفقیت ذخیره شد: '+file.name);
  } catch (error) {
    if (error.name !== 'AbortError') message('ذخیره در مسیر انتخابی ممکن نشد. از دانلود یا اشتراک‌گذاری استفاده کنید.');
  } finally { endFileOperation(); }
}
$('save-as').onclick = () => void saveToPath(false);
$('save-folder').onclick = async () => { if(!key||sharing)return; sharing=true;clearTimeout(timer);clearTimeout(hiddenTimer);try{const root=await window.showDirectoryPicker({mode:'readwrite'});await folderStore8(root);await folderLabel6(); message('مسیر ثابت ذخیره انتخاب شد.');}catch(e){if(e.name!=='AbortError')report(e)}finally{endFileOperation()}};
// Native file chooser can temporarily hide the web app. Resume normal timeout on return.
for (const id of ['recovery','replace-backup']) {
  const input = $(id);
  input.addEventListener('click', () => { if (key) { sharing=true; clearTimeout(timer); clearTimeout(hiddenTimer); } });
  input.addEventListener('change', endFileOperation);
  input.addEventListener('cancel', endFileOperation);
}
for (const name of ['pointerdown', 'keydown', 'touchstart', 'wheel']) document.addEventListener(name, activity, { passive: true });
document.addEventListener('visibilitychange', () => {
  clearTimeout(hiddenTimer);
  if (sharing) return;
  if (document.hidden && key) { hiddenAt = Date.now(); hiddenTimer = setTimeout(() => { if (document.hidden && key) void lock(); }, away5); }
  else if (key) { if (hiddenAt && Date.now()-hiddenAt >= away5) void lock(); else activity(); hiddenAt = 0; }
});
window.addEventListener('pagehide', () => { if (key) void lock(); });
try {
  if (!isSecureContext) throw new Error('اجرای برنامه به HTTPS نیاز دارد.');
  readDevice();
  configureGate();
  navigator.serviceWorker?.register('/sw.js', {scope:'/', updateViaCache:'none'}).catch(() => message('آماده‌سازی حالت آفلاین ناموفق بود.'));
} catch {
  $('submit').disabled = true;
  message('فضای ذخیره‌سازی امن در دسترس نیست یا فایل گاوصندوق آسیب دیده است.');
}

function folderDB8(){return new Promise((resolve,reject)=>{const r=indexedDB.open('daraiban-backup-path',1);r.onupgradeneeded=()=>r.result.createObjectStore('paths');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function folderStore8(handle){const db=await folderDB8();try{await new Promise((resolve,reject)=>{const t=db.transaction('paths','readwrite');t.objectStore('paths').put(handle,'folder');t.oncomplete=resolve;t.onerror=()=>reject(t.error)})}finally{db.close()}}
async function folderRead8(){const db=await folderDB8();try{return await new Promise((resolve,reject)=>{const r=db.transaction('paths').objectStore('paths').get('folder');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}finally{db.close()}}
async function folderLabel6(){try{const root=await folderRead8();$('folder6').textContent=root?'مسیر ثابت: '+root.name:'مسیر ثابت: انتخاب نشده';}catch{$('folder6').textContent='مسیر ثابت در دسترس نیست';}}
async function oneBackup8(){if(!key||sharing||locking)return;const plain=$('backup-kind6').value==='plain';if(plain&&!confirm('پشتیبان بدون رمز شامل تمام اطلاعات مالی است. ادامه می‌دهید؟'))return;sharing=true;clearTimeout(timer);clearTimeout(hiddenTimer);try{let root;try{root=await folderRead8();if(root&&await root.queryPermission({mode:'readwrite'})!=='granted'){if(await root.requestPermission({mode:'readwrite'})!=='granted')root=null;}}catch{root=null;}if(plain){await prepareBackup();}else{await flush();if(!key)return;prepared=new File([JSON.stringify(record)],'DARAIBAN-AK-V25-'+new Date().toISOString().replace(/[:.]/g,'-')+'.daraiban',{type:'application/json'});$('download').hidden=false;$('share').hidden=!navigator.canShare?.({files:[prepared]});$('save-as').hidden=typeof window.showSaveFilePicker!=='function';}if(!prepared||!key)return;if(root){const h=await root.getFileHandle(prepared.name,{create:true});const w=await h.createWritable();await w.write(prepared);await w.close();localStorage.setItem('daraiban.backup.last',new Date().toISOString());message('پشتیبان ذخیره شد: '+prepared.name);}else{message('مسیر ثابت در دسترس نیست؛ فایل آماده است. دانلود دستی را انتخاب کنید.');}}catch(e){message('ذخیره ناموفق: '+e.message+'؛ در صورت آماده بودن فایل، دانلود دستی را انتخاب کنید.');}finally{endFileOperation();}}


let theme10=localStorage.getItem('daraiban.theme10')||'auto';
function applyTheme10(){let day=theme10==='day'||(theme10==='auto'&&!matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.day=day?'yes':'no';try{if(frame?.contentDocument)frame.contentDocument.documentElement.dataset.day=day?'yes':'no'}catch{}const b=document.getElementById('theme10');if(b){b.textContent=theme10==='auto'?'◐':day?'☀':'☾';b.title=theme10==='auto'?'خودکار':day?'روز':'شب'}}
document.getElementById('theme10').onclick=()=>{theme10=({auto:'day',day:'night',night:'auto'})[theme10];localStorage.setItem('daraiban.theme10',theme10);applyTheme10()};matchMedia('(prefers-color-scheme: dark)').addEventListener('change',applyTheme10);applyTheme10();

function strong11(s){return /^[0-9]{4,14}$/.test(s)}
$('show11').onchange=()=>{for(const id of ['old11','new11','repeat11']) $(id).type=$('show11').checked?'text':'password'};
$('change11').onsubmit=async e=>{e.preventDefault();if(!key||locking)return;const old=$('old11').value,n=$('new11').value,r=$('repeat11').value,g=generation;if(!strong11(n)||n!==r){message('رمز جدید ۴ تا ۱۴ رقم انگلیسی باشد و تکرار آن یکسان باشد.');return}try{const next=await changeVaultPassword(record,old,n);await flush();if(!key||locking||g!==generation)return;storeRecord({...record,salt:next.salt,wrap:next.wrap},binding);prepared=undefined;message('رمز تغییر کرد. پشتیبان جدید تهیه کنید.');}catch(e){message('تغییر رمز انجام نشد؛ رمز فعلی را بررسی کنید.')}finally{for(const id of ['old11','new11','repeat11'])$(id).value=''}};
function clock11(){const d=new Date();$('clock11').style.whiteSpace='nowrap';$('clock11').textContent=d.toLocaleTimeString('fa-IR-u-nu-latn',{hour:'2-digit',minute:'2-digit'})+' | '+d.toLocaleDateString('fa-IR-u-ca-persian-nu-arabext',{weekday:'long',year:'numeric',month:'2-digit',day:'2-digit'})}clock11();setInterval(clock11,1000);
const unusedExport25=async()=>{if(!key||locking)return;if(!confirm('این فایل بدون رمز است و شامل اطلاعات مالی شماست. ادامه می‌دهید؟'))return;try{await flush();if(!key||locking)return;const snap=JSON.parse(state.raw225_daraiban_v20_snapshot||'{}');const history=JSON.parse(state.raw225_daraiban_v22_performance||'[]');const data={format:'daraiban-readable-v25',currency:'IRR',exportedAt:new Date().toISOString(),rows:snap.rows||[],transactions:snap.transactions||[],dividends:snap.dividends||[],performance:history};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='DARAIBAN-CHATGPT-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);message('خروجی خوانا آماده شد؛ فایل پشتیبان رمزنگاری‌شده جداگانه است.')}catch(e){message('ساخت خروجی ناموفق بود.')}};

function validatePlain25(p){if(p.version!==25||!p.state||Array.isArray(p.state)||typeof p.state!=='object')throw new Error('ساختار پشتیبان معتبر نیست.');const entries=Object.entries(p.state);if(entries.some(([k,v])=>!/^raw225_[a-zA-Z0-9_]+$/.test(k)||typeof v!=='string'))throw new Error('محتوای پشتیبان معتبر نیست.');const snap=p.state.raw225_daraiban_v20_snapshot;if(snap){const x=JSON.parse(snap);if(!Array.isArray(x.rows)||!Array.isArray(x.transactions)||!Array.isArray(x.logs))throw new Error('ساختار دارایی‌ها معتبر نیست.');}return Object.assign(Object.create(null),p.state)}

for(const btn of document.querySelectorAll("[data-panel]")){btn.addEventListener("click",()=>{const panel=$(btn.dataset.panel);const was=panel.hidden;for(const p of document.querySelectorAll("#settings .security-card"))p.hidden=true;panel.hidden=!was;});}

for(const [id,storage,def,values] of [['idle5','daraiban.idle5',5,[1,2,5,10,15,30,60]],['away5','daraiban.away5',1,[0,1,2,5,10,15,30]]]){const el=$(id);for(const n of values){const o=document.createElement('option');o.value=n;o.textContent=n===0?'فوری':n.toLocaleString('fa-IR-u-nu-latn')+' دقیقه';el.append(o)}const saved=Number(localStorage.getItem(storage)??def);el.value=values.includes(saved)?saved:def;const apply=()=>{const n=Number(el.value);if(id==='idle5')inactivity=n*60000;else away5=n*60000;activity()};apply();el.onchange=()=>{localStorage.setItem(storage,el.value);apply()}}$('lock5').onclick=()=>void lock();

let audio8;async function sound8(test=false){try{if(test){audio8??=new (window.AudioContext||window.webkitAudioContext)();await audio8.resume()}if(!audio8||audio8.state!=='running')return;for(let i=0;i<4;i++){const o=audio8.createOscillator(),g=audio8.createGain(),t=audio8.currentTime+i*.36;o.type="triangle";o.frequency.value=i%2?1450:1050;g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.75,t+.015);g.gain.setValueAtTime(.75,t+.23);g.gain.exponentialRampToValueAtTime(.001,t+.30);o.connect(g);g.connect(audio8.destination);o.start(t);o.stop(t+.32)}}catch{}}
let toastTimer8;function toast8(msg){document.getElementById('toast8')?.remove();const el=document.createElement('aside');el.id='toast8';const t=document.createElement('span');t.textContent=msg;const b=document.createElement('button');b.textContent='×';b.setAttribute('aria-label','بستن هشدار');b.onclick=()=>el.remove();el.append(t,b);document.body.append(el);clearTimeout(toastTimer8);toastTimer8=setTimeout(()=>el.remove(),10000)}
if(!history.state?.akGuard8)history.pushState({akGuard8:true},'');window.addEventListener('popstate',()=>{if(key){if($('settings').open)$('settings').close();else if(!frame?.contentWindow?.closePage8?.()&&confirm('از دارایی‌بان خارج شوید؟')){void lock();}history.pushState({akGuard8:true},'')}else history.pushState({akGuard8:true},'')});
