'use strict';

const actions = {
  click: { watch7, instagram5, openSecurity25, restorePicker10, backupNow8, addCash224, applyBoursePreview, applyManual20, backup, checkBourse, closeQuoteDialog,
    commitSplit, configure21, configureSplit, detail223, detailAction223, fixSale221, go,
    manualQuote20, openForm, pick223, quickTrade, record21, removeCash224, removeRow,
    removeSection, reset, showSplit, tradeForm, retryBourse86, updateBoursePrices },
  input: { search20 },
  change: { restore, toggleSection },
  submit: { addSection, saveForm }
};

function argumentsFor(source, event, allowPair = false) {
  if (!source) return [];
  if (source === 'event') return [event];
  if (source === 'this.value') return [event.target.value];
  if (/^\d+$/.test(source)) return [Number(source)];
  const pair = /^(\d+|'[^']*'),'([^']*)'$/.exec(source);
  if (allowPair && pair) return [...argumentsFor(pair[1], event), pair[2]];
  if (source.startsWith('"')) {
    try {
      const arg = JSON.parse(source);
      if (typeof arg === 'string') return [arg];
    } catch { return null; }
  }
  if (source.startsWith("'") && source.endsWith("'")) return [source.slice(1, -1)];
  return null;
}

function handleAction(event) {
  const attr = 'data-action-' + event.type;
  const target = event.target.closest('[' + attr + ']');
  if (!target) return;
  if (event.type === 'submit') event.preventDefault();
  const source = target.getAttribute(attr);
  if (source === 'asset22=this.value;render()') {
    asset22 = target.value;
    render();
    return;
  }
  const hp = /^homePeriod10=(\d+);render\(\)$/.exec(source); if(hp){homePeriod10=Number(hp[1]);render();return;}
  const period = /^period22=(\d+);render\(\)$/.exec(source);
  if (period) {
    period22 = Number(period[1]);
    render();
    return;
  }
  const selectedAccount = /^account=("(?:[^"\\]|\\.)*");go\('account'\)$/.exec(source);
  if (selectedAccount) {
    account = JSON.parse(selectedAccount[1]);
    go('account');
    return;
  }
  const close = /^(?:document\.getElementById\('|this\.closest\('#)(detail223|trade-modal|quick-trade-modal)'\)\.remove\(\)$/.exec(source);
  if (close) {
    document.getElementById(close[1])?.remove();
    return;
  }
  const call = /^([a-zA-Z0-9]+)\(([\s\S]*)\)$/.exec(source);
  if (!call || !Object.hasOwn(actions[event.type], call[1])) return;
  const args = argumentsFor(call[2], event, ['go', 'detailAction223', 'tradeForm'].includes(call[1]));
  if (args) actions[event.type][call[1]](...args);
}

for (const name of Object.keys(actions)) document.addEventListener(name, handleAction);
for (const name of ['pointerdown', 'keydown', 'touchstart', 'wheel']) {
  document.addEventListener(name, bridge.activity, { passive: true });
}
window.getPortfolioPage = () => ({page, filter, account});
const resumePage = bridge.resume();
if (resumePage && ['home','assets','account','reports','history','transactions','settings','market','sections','chart','charts','returns','performance'].includes(resumePage.page)) {
  try { account = resumePage.account || ''; go(resumePage.page, resumePage.filter || ''); } catch { go('home'); }
} else render();
