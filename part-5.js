
/* v19.3: live three-digit separators for financial inputs. */
function readGrouped(v){const t=String(v??'').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[,٬\s]/g,'').replace(/٫/g,'.');return t.trim()===''?0:Number(t)}
function groupValue(v){let raw=String(v??'').replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776)).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[٬,\s]/g,'').replace(/٫/g,'.').replace(/[^0-9.]/g,'');let parts=raw.split('.');return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g,',')+(parts.length>1?'.'+parts.slice(1).join(''):'')}
function groupInput(el){if(!el||el.dataset.grouped!=='1')return;const before=el.value,at=el.selectionStart??before.length,oldDigits=before.slice(0,at).replace(/[,٬\s]/g,'').length;const formatted=groupValue(before);if(before!==formatted){el.value=formatted;let pos=0,count=0;while(pos<formatted.length&&count<oldDigits){if(formatted[pos]!==',')count++;pos++}try{el.setSelectionRange(pos,pos)}catch(e){}}}
document.addEventListener('input',e=>groupInput(e.target));
const groupedObserver=new MutationObserver(()=>{document.querySelectorAll('input[data-grouped="1"]').forEach(el=>{if(el!==document.activeElement&&el.value!==groupValue(el.value))el.value=groupValue(el.value)})});
groupedObserver.observe(document.body,{subtree:true,childList:true});
document.querySelectorAll('input[data-grouped="1"]').forEach(el=>el.value=groupValue(el.value));
