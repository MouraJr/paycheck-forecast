import { loadData, saveData, uid } from './storage.js';
import { todayISO, formatDate, addDays } from './dates.js';
import { buildTimeline, paycycleSummary, forecastSummary, billOccurrencesIn } from './projection.js';

let data = loadData();
let activeTab = 'dashboard';
let deferredInstall = null;

const main = document.getElementById('main');
const dialogEl = document.getElementById('dialog');

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY'];

function fmt(v) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: data.currency || 'USD' }).format(v);
  } catch {
    return `$${(+v).toFixed(2)}`;
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function nextOccurrence(bill) {
  return billOccurrencesIn(bill, todayISO(), addDays(todayISO(), 90))[0] || null;
}

function billSchedule(bill) {
  const next = nextOccurrence(bill);
  if (bill.frequency === 'weekly') return `Weekly · next ${formatDate(next || bill.anchorDate)}`;
  if (bill.frequency === 'biweekly') return `Every 2 weeks · next ${formatDate(next || bill.anchorDate)}`;
  if (bill.frequency === 'monthly') return `Monthly · due on the ${ordinal(bill.dueDay)} · next ${formatDate(next || '')}`;
  return `One time · ${formatDate(bill.date)}`;
}

function openDialog(html) {
  dialogEl.innerHTML = html;
  const form = dialogEl.querySelector('form');
  form.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialogEl.close()));
  dialogEl.showModal();
  return form;
}

function closeDialog() {
  if (dialogEl.open) dialogEl.close();
}

function openBalanceDialog() {
  const form = openDialog(`
    <form>
      <h2>Current balance</h2>
      <label>Balance right now
        <input name="balance" type="number" step="0.01" inputmode="decimal" value="${data.balance}" required>
      </label>
      <p class="hint">Enter the spendable balance of the account your bills are paid from. Assumes today's transactions have already cleared.</p>
      <div class="dialog-actions">
        <button type="button" class="btn ghost" data-close>Cancel</button>
        <button type="submit" class="btn primary">Save</button>
      </div>
    </form>
  `);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    data.balance = Math.round(parseFloat(form.elements.balance.value || '0') * 100) / 100;
    persist();
    closeDialog();
  });
}

function billFields(b) {
  const freq = b?.frequency || 'monthly';
  return `
    <label>Name
      <input name="name" value="${esc(b?.name || '')}" required maxlength="60" placeholder="Electric bill">
    </label>
    <label>Amount
      <input name="amount" type="number" step="0.01" min="0" inputmode="decimal" value="${b?.amount ?? ''}" required placeholder="85.00">
    </label>
    <label>Repeats
      <select name="frequency">
        ${['monthly', 'weekly', 'biweekly', 'once'].map((f) => `<option value="${f}" ${freq === f ? 'selected' : ''}>${{ monthly: 'Every month', weekly: 'Every week', biweekly: 'Every 2 weeks', once: 'One time' }[f]}</option>`).join('')}
      </select>
    </label>
    <div data-show="monthly" class="${freq === 'monthly' ? '' : 'hidden'}">
      <label>Due day of month
        <input name="dueDay" type="number" min="1" max="31" value="${b?.dueDay ?? 1}">
      </label>
    </div>
    <div data-show="weekly biweekly" class="${['weekly', 'biweekly'].includes(freq) ? '' : 'hidden'}">
      <label>Last due date (anchor)
        <input name="anchorDate" type="date" value="${b?.anchorDate || todayISO()}">
      </label>
    </div>
    <div data-show="once" class="${freq === 'once' ? '' : 'hidden'}">
      <label>Date
        <input name="date" type="date" value="${b?.date || todayISO()}">
      </label>
    </div>
  `;
}

function wireBillDialogVisibility(form) {
  const freqSel = form.querySelector('select[name="frequency"]');
  freqSel.addEventListener('change', () => {
    form.querySelectorAll('[data-show]').forEach((div) => {
      div.classList.toggle('hidden', !div.dataset.show.split(' ').includes(freqSel.value));
    });
  });
}

function openBillDialog(bill) {
  const form = openDialog(`
    <form>
      <h2>${bill ? 'Edit bill' : 'Add bill'}</h2>
      ${billFields(bill)}
      <div class="dialog-actions">
        <button type="button" class="btn ghost" data-close>Cancel</button>
        <button type="submit" class="btn primary">${bill ? 'Save' : 'Add bill'}</button>
      </div>
    </form>
  `);
  wireBillDialogVisibility(form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = bill ? { ...bill } : { id: uid() };
    f.name = form.elements.name.value.trim();
    f.amount = Math.round(parseFloat(form.elements.amount.value || '0') * 100) / 100;
    f.frequency = form.elements.frequency.value;
    if (f.frequency === 'monthly') f.dueDay = Math.min(31, Math.max(1, parseInt(form.elements.dueDay.value, 10) || 1));
    if (f.frequency === 'weekly' || f.frequency === 'biweekly') f.anchorDate = form.elements.anchorDate.value || todayISO();
    if (f.frequency === 'once') f.date = form.elements.date.value || todayISO();
    if (bill) {
      data.bills = data.bills.map((b) => (b.id === bill.id ? f : b));
    } else {
      data.bills.push(f);
    }
    persist();
    closeDialog();
  });
}

function persist() {
  saveData(data);
  render();
}

function payFreqLabel(p) {
  return { weekly: 'Every week', biweekly: 'Every 2 weeks', semimonthly: 'Twice a month', monthly: 'Every month' }[p.frequency];
}

function renderDashboard() {
  const today = todayISO();
  if (!data.paycheck) {
    main.innerHTML = `
      <section class="card center">
        <div class="emoji">📅</div>
        <h2>Welcome to Paycheck Forecast</h2>
        <p>Tell me when you get paid and what bills you owe. I'll show you exactly how much is safe to spend until your next paycheck — and warn you if you'll come up short.</p>
        <button class="btn primary" data-goto="settings">Set up my paycheck</button>
      </section>
    `;
    return;
  }
  const s = paycycleSummary(data, today);
  const alertHtml = s.shortfall > 0
    ? `<section class="banner danger">
         <strong>You're ${fmt(s.shortfall)} short before payday.</strong>
         <span>Your balance won't cover the bills due before ${formatDate(s.payday, { weekday: true })}. Move money or shift a bill if you can.</span>
       </section>`
    : (s.lowestPoint < s.cushion && s.cushion > 0
        ? `<section class="banner warn"><strong>Tight cycle.</strong><span>You'll dip into your ${fmt(s.cushion)} cushion before payday.</span></section>`
        : '');
  const billsHtml = s.rows.length
    ? s.rows.map((r) => `
        <div class="row ${r.balanceAfter < 0 ? 'neg' : ''}">
          <div class="row-main">
            <span class="row-date">${formatDate(r.date, { weekday: true })}</span>
            <span class="row-name">${esc(r.name)}</span>
          </div>
          <div class="row-side">
            <span class="row-amount">-${fmt(r.amount)}</span>
            <span class="row-balance">${fmt(r.balanceAfter)} left</span>
          </div>
        </div>`).join('')
    : `<p class="empty">No bills due before your next paycheck. Everything you have is yours to spend. 🎉</p>`;
  main.innerHTML = `
    ${alertHtml}
    <section class="hero">
      <span class="hero-label">Safe to spend until ${formatDate(s.payday, { weekday: true })}</span>
      <span class="hero-value">${fmt(Math.max(0, s.safeToSpend))}</span>
      <span class="hero-sub">Next paycheck: ${formatDate(s.payday, { weekday: true })} · ${s.daysUntil === 0 ? 'today' : `in ${s.daysUntil} day${s.daysUntil === 1 ? '' : 's'}`} · ${fmt(data.paycheck.amount)}</span>
    </section>
    <section class="card">
      <div class="card-head">
        <h2>Bills before payday</h2>
        <button class="btn small ghost" data-action="edit-balance">Balance: ${fmt(data.balance)}</button>
      </div>
      ${billsHtml}
      ${s.rows.length ? `<div class="row total"><span>Total due</span><span>-${fmt(s.totalDue)}</span></div>` : ''}
    </section>
    <section class="card">
      <div class="card-head"><h2>Your setup</h2></div>
      <div class="kv"><span>Balance</span><b>${fmt(data.balance)}</b></div>
      <div class="kv"><span>Paycheck</span><b>${fmt(data.paycheck.amount)} · ${payFreqLabel(data.paycheck)}</b></div>
      <div class="kv"><span>Cushion kept</span><b>${fmt(data.cushion)}</b></div>
      <button class="btn ghost full" data-goto="settings">Edit setup</button>
    </section>
  `;
}

function chartSVG(timeline) {
  const W = 340;
  const H = 150;
  const padT = 12;
  const padB = 22;
  const padX = 4;
  const fs = forecastSummary(timeline);
  const values = [data.balance, fs.lowest, fs.highest, 0];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (d) => padX + (Math.max(0, Math.min(60, (new Date(d) - new Date(timeline.today)) / 86400000)) / 60) * (W - padX * 2);
  const y = (v) => padT + ((max - v) / span) * (H - padT - padB);
  const pts = [[x(timeline.today), y(data.balance)]];
  for (const e of timeline.events) pts.push([x(e.date), y(e.balanceAfter)]);
  let path = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) path += ` H ${pts[i][0].toFixed(1)} V ${pts[i][1].toFixed(1)}`;
  const area = `${path} L ${pts[pts.length - 1][0].toFixed(1)} ${H - padB} L ${pts[0][0].toFixed(1)} ${H - padB} Z`;
  const zeroY = y(0);
  const ticks = [0, 15, 30, 45, 60].map((d) => {
    const date = addDays(timeline.today, d);
    return `<text x="${x(date).toFixed(1)}" y="${H - 6}" text-anchor="${d === 0 ? 'start' : d === 60 ? 'end' : 'middle'}">${formatDate(date)}</text>`;
  }).join('');
  return `
    <svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Projected balance over the next 60 days">
      ${min < 0 ? `<rect x="${padX}" y="${zeroY.toFixed(1)}" width="${W - padX * 2}" height="${(H - padB - zeroY).toFixed(1)}" class="chart-neg"/>` : ''}
      <path d="${area}" class="chart-area"/>
      ${min < 0 ? `<line x1="${padX}" y1="${zeroY.toFixed(1)}" x2="${W - padX}" y2="${zeroY.toFixed(1)}" class="chart-zero"/>` : ''}
      <path d="${path}" class="chart-line"/>
      ${ticks}
    </svg>
  `;
}

function renderForecast() {
  const today = todayISO();
  if (!data.paycheck) {
    main.innerHTML = `<section class="card center"><p>Add your paycheck and bills first.</p><button class="btn primary" data-goto="settings">Set up</button></section>`;
    return;
  }
  const timeline = buildTimeline(data, today, 60);
  const fs = forecastSummary(timeline);
  const eventsHtml = timeline.events.length
    ? timeline.events.map((e) => `
        <div class="row ${e.type === 'paycheck' ? 'pay' : e.balanceAfter < 0 ? 'neg' : ''}">
          <div class="row-main">
            <span class="row-date">${formatDate(e.date, { weekday: true })}</span>
            <span class="row-name">${esc(e.label)}</span>
          </div>
          <div class="row-side">
            <span class="row-amount ${e.amount > 0 ? 'pos' : ''}">${e.amount > 0 ? '+' : ''}${fmt(e.amount)}</span>
            <span class="row-balance">${fmt(e.balanceAfter)}</span>
          </div>
        </div>`).join('')
    : `<p class="empty">Nothing scheduled in the next 60 days.</p>`;
  main.innerHTML = `
    <section class="card">
      <div class="card-head"><h2>Next 60 days</h2></div>
      ${chartSVG(timeline)}
      <div class="kv"><span>Lowest projected balance</span><b class="${fs.lowest < 0 ? 'neg-text' : ''}">${fmt(fs.lowest)}</b></div>
      ${fs.lowest < 0 ? `<p class="hint danger-text">You're projected to go negative. Consider shifting a bill due date or moving money beforehand.</p>` : ''}
    </section>
    <section class="card">
      <div class="card-head"><h2>Timeline</h2></div>
      ${eventsHtml}
    </section>
  `;
}

function renderBills() {
  const sorted = [...data.bills].sort((a, b) => {
    const na = nextOccurrence(a) || '9999-12-31';
    const nb = nextOccurrence(b) || '9999-12-31';
    return na.localeCompare(nb);
  });
  const listHtml = sorted.length
    ? sorted.map((b) => `
        <div class="row">
          <div class="row-main">
            <span class="row-name">${esc(b.name)}</span>
            <span class="row-sub">${esc(billSchedule(b))}</span>
          </div>
          <div class="row-side">
            <span class="row-amount">${fmt(b.amount)}</span>
            <span class="row-actions">
              <button class="icon-btn" data-edit="${b.id}" aria-label="Edit">✏️</button>
              <button class="icon-btn" data-delete="${b.id}" aria-label="Delete">🗑️</button>
            </span>
          </div>
        </div>`).join('')
    : `<p class="empty">No bills yet. Add rent, utilities, subscriptions — anything that comes out regularly, so the forecast is accurate.</p>`;
  main.innerHTML = `
    <section class="card">
      <div class="card-head">
        <h2>Bills</h2>
        <button class="btn small primary" data-action="add-bill">+ Add</button>
      </div>
      ${listHtml}
    </section>
  `;
}

function renderSettings() {
  const p = data.paycheck || { frequency: 'biweekly', amount: '', anchorDate: todayISO() };
  const freq = p.frequency;
  main.innerHTML = `
    <form id="settings-form">
      <section class="card">
        <div class="card-head"><h2>Money</h2></div>
        <label>Current balance
          <input name="balance" type="number" step="0.01" inputmode="decimal" value="${data.balance}" required>
        </label>
        <label>Cushion to keep untouched
          <input name="cushion" type="number" step="0.01" min="0" inputmode="decimal" value="${data.cushion}">
        </label>
        <p class="hint">"Safe to spend" subtracts this buffer so you never cut it to exactly zero.</p>
        <label>Currency
          <select name="currency">
            ${[...CURRENCIES, 'other'].map((c) => `<option value="${c}" ${(data.currency === c) || (!CURRENCIES.includes(data.currency) && c === 'other') ? 'selected' : ''}>${c === 'other' ? 'Other' : c}</option>`).join('')}
          </select>
        </label>
        <label class="${CURRENCIES.includes(data.currency) ? 'hidden' : ''}" data-custom-currency>Code
          <input name="customCurrency" maxlength="3" value="${CURRENCIES.includes(data.currency) ? '' : esc(data.currency)}" placeholder="e.g. MXN">
        </label>
      </section>
      <section class="card">
        <div class="card-head"><h2>Paycheck</h2></div>
        <label>How often are you paid?
          <select name="frequency">
            ${[['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['semimonthly', 'Twice a month'], ['monthly', 'Every month']].map(([v, l]) => `<option value="${v}" ${freq === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </label>
        <label>Take-home amount per paycheck
          <input name="payAmount" type="number" step="0.01" min="0" inputmode="decimal" value="${p.amount ?? ''}" required placeholder="1500.00">
        </label>
        <div data-freq="weekly biweekly" class="${['weekly', 'biweekly'].includes(freq) ? '' : 'hidden'}">
          <label>Last payday (anchor)
            <input name="anchorDate" type="date" value="${p.anchorDate || todayISO()}">
          </label>
        </div>
        <div data-freq="monthly" class="${freq === 'monthly' ? '' : 'hidden'}">
          <label>Pay day of month
            <input name="dayOfMonth" type="number" min="1" max="31" value="${p.dayOfMonth ?? 1}">
          </label>
        </div>
        <div data-freq="semimonthly" class="${freq === 'semimonthly' ? '' : 'hidden'}">
          <label>First pay day of month
            <input name="day1" type="number" min="1" max="31" value="${p.day1 ?? 15}">
          </label>
          <label>Second pay day of month
            <input name="day2" type="number" min="1" max="31" value="${p.day2 ?? 31}">
          </label>
        </div>
        <p class="hint">For weekly / every-2-weeks pay, set "Last payday" to the most recent day you were paid. The app projects from there.</p>
      </section>
      <button type="submit" class="btn primary full">Save settings</button>
    </form>
    <section class="card">
      <div class="card-head"><h2>Your data</h2></div>
      <p class="hint">Everything is stored on this device only — no account, no cloud, nothing leaves your phone.</p>
      <div class="btn-col">
        <button class="btn ghost" data-action="export">Export backup</button>
        <button class="btn ghost" data-action="import">Import backup</button>
        <button class="btn danger" data-action="reset">Reset everything</button>
        ${deferredInstall ? '<button class="btn primary" data-action="install">Install app on this device</button>' : ''}
      </div>
      <input type="file" id="import-file" accept="application/json" class="hidden">
    </section>
  `;

  const form = document.getElementById('settings-form');
  const freqSel = form.elements.frequency;
  freqSel.addEventListener('change', () => {
    form.querySelectorAll('[data-freq]').forEach((div) => {
      div.classList.toggle('hidden', !div.dataset.freq.split(' ').includes(freqSel.value));
    });
  });
  const curSel = form.elements.currency;
  curSel.addEventListener('change', () => {
    form.querySelector('[data-custom-currency]').classList.toggle('hidden', curSel.value !== 'other');
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const currency = curSel.value === 'other'
      ? (form.elements.customCurrency.value.trim().toUpperCase() || 'USD')
      : curSel.value;
    data.balance = Math.round(parseFloat(form.elements.balance.value || '0') * 100) / 100;
    data.cushion = Math.max(0, Math.round(parseFloat(form.elements.cushion.value || '0') * 100) / 100);
    data.currency = currency;
    const frequency = freqSel.value;
    const paycheck = { frequency, amount: Math.round(parseFloat(form.elements.payAmount.value || '0') * 100) / 100 };
    if (frequency === 'weekly' || frequency === 'biweekly') paycheck.anchorDate = form.elements.anchorDate.value || todayISO();
    if (frequency === 'monthly') paycheck.dayOfMonth = Math.min(31, Math.max(1, parseInt(form.elements.dayOfMonth.value, 10) || 1));
    if (frequency === 'semimonthly') {
      paycheck.day1 = Math.min(31, Math.max(1, parseInt(form.elements.day1.value, 10) || 1));
      paycheck.day2 = Math.min(31, Math.max(1, parseInt(form.elements.day2.value, 10) || 31));
    }
    data.paycheck = paycheck;
    persist();
    showConfirm('Settings saved');
  });
}

function showConfirm(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

function render() {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.tab === activeTab));
  if (activeTab === 'dashboard') renderDashboard();
  else if (activeTab === 'forecast') renderForecast();
  else if (activeTab === 'bills') renderBills();
  else renderSettings();
}

document.querySelectorAll('.tab').forEach((t) => {
  t.addEventListener('click', () => {
    activeTab = t.dataset.tab;
    render();
    window.scrollTo(0, 0);
  });
});

main.addEventListener('click', (e) => {
  const goto = e.target.closest('[data-goto]');
  if (goto) {
    activeTab = goto.dataset.goto;
    render();
    return;
  }
  const action = e.target.closest('[data-action]');
  if (action) {
    const a = action.dataset.action;
    if (a === 'edit-balance') openBalanceDialog();
    if (a === 'add-bill') openBillDialog(null);
    if (a === 'export') {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'paycheck-forecast-backup.json';
      link.click();
      URL.revokeObjectURL(url);
    }
    if (a === 'import') document.getElementById('import-file').click();
    if (a === 'install' && deferredInstall) {
      deferredInstall.prompt();
      deferredInstall = null;
      render();
    }
    if (a === 'reset' && confirm('Delete all your data on this device? This cannot be undone.')) {
      data = { balance: 0, cushion: 0, currency: 'USD', paycheck: null, bills: [] };
      persist();
    }
    return;
  }
  const edit = e.target.closest('[data-edit]');
  if (edit) {
    openBillDialog(data.bills.find((b) => b.id === edit.dataset.edit));
    return;
  }
  const del = e.target.closest('[data-delete]');
  if (del && confirm('Delete this bill?')) {
    data.bills = data.bills.filter((b) => b.id !== del.dataset.delete);
    persist();
  }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'import-file' && e.target.files[0]) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.bills)) throw new Error('bad');
        data = { ...data, ...parsed };
        persist();
        showConfirm('Backup imported');
      } catch {
        alert('That file doesn\'t look like a valid backup.');
      }
    };
    reader.readAsText(e.target.files[0]);
    e.target.value = '';
  }
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  if (activeTab === 'settings') render();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}

render();
