import { DAY_MS, parseDate, addDays, addMonths, daysBetween, clampDay, monthDate } from './dates.js';

export const FREQUENCIES = ['weekly', 'biweekly', 'semimonthly', 'monthly'];
export const BILL_FREQUENCIES = ['monthly', 'weekly', 'biweekly', 'once'];

export const round2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

function stepDays(freq) {
  return freq === 'weekly' ? 7 : 14;
}

export function nextPaycheck(today, p) {
  if (!p) return null;
  if (p.frequency === 'weekly' || p.frequency === 'biweekly') {
    const step = stepDays(p.frequency);
    let d = p.anchorDate;
    if (d > today) return d;
    const k = Math.floor((parseDate(today) - parseDate(d)) / (step * DAY_MS)) + 1;
    return addDays(d, k * step);
  }
  if (p.frequency === 'monthly') {
    let [y, m] = today.split('-').map(Number);
    for (let i = 0; i <= 13; i++) {
      const [yy, mm] = addMonths(y, m, i);
      const d = monthDate(yy, mm, p.dayOfMonth);
      if (d > today) return d;
    }
    return null;
  }
  if (p.frequency === 'semimonthly') {
    let [y, m] = today.split('-').map(Number);
    for (let i = 0; i <= 13; i++) {
      const [yy, mm] = addMonths(y, m, i);
      const candidates = [monthDate(yy, mm, p.day1), monthDate(yy, mm, p.day2)].sort();
      for (const d of candidates) {
        if (d > today) return d;
      }
    }
    return null;
  }
  return null;
}

export function billOccurrencesIn(bill, fromExclusive, toInclusive) {
  const out = [];
  if (!bill || toInclusive <= fromExclusive) return out;
  if (bill.frequency === 'once') {
    if (bill.date > fromExclusive && bill.date <= toInclusive) out.push(bill.date);
    return out;
  }
  if (bill.frequency === 'monthly') {
    let [y, m] = fromExclusive.split('-').map(Number);
    const [ty, tm] = toInclusive.split('-').map(Number);
    let guard = 0;
    while ((y < ty || (y === ty && m <= tm)) && guard++ < 200) {
      const d = monthDate(y, m, bill.dueDay);
      if (d > fromExclusive && d <= toInclusive) out.push(d);
      [y, m] = addMonths(y, m, 1);
    }
    return out;
  }
  const step = stepDays(bill.frequency);
  let d = bill.anchorDate;
  if (!d) return out;
  const gap = Math.floor((parseDate(fromExclusive) - parseDate(d)) / (step * DAY_MS)) + 1;
  if (gap > 0) d = addDays(d, gap * step);
  let guard = 0;
  while (d <= toInclusive && guard++ < 500) {
    out.push(d);
    d = addDays(d, step);
  }
  return out;
}

export function buildTimeline(data, today, horizonDays = 60) {
  const horizon = addDays(today, horizonDays);
  const events = [];
  let p = nextPaycheck(today, data.paycheck);
  let guard = 0;
  while (p && p <= horizon && guard++ < 200) {
    events.push({ date: p, type: 'paycheck', label: 'Paycheck', amount: round2(data.paycheck.amount) });
    p = nextPaycheck(p, data.paycheck);
  }
  for (const bill of data.bills || []) {
    for (const d of billOccurrencesIn(bill, today, horizon)) {
      events.push({ date: d, type: 'bill', label: bill.name, amount: -round2(bill.amount), billId: bill.id });
    }
  }
  events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const rank = (e) => (e.type === 'paycheck' ? 0 : 1);
    return rank(a) - rank(b);
  });
  let bal = round2(data.balance);
  for (const e of events) {
    bal = round2(bal + e.amount);
    e.balanceAfter = bal;
  }
  return { events, horizon, today };
}

export function paycycleSummary(data, today) {
  const payday = nextPaycheck(today, data.paycheck);
  if (!payday) return null;
  const bills = [];
  for (const bill of data.bills || []) {
    for (const d of billOccurrencesIn(bill, today, addDays(payday, -1))) {
      bills.push({ id: bill.id, name: bill.name, amount: round2(bill.amount), date: d });
    }
  }
  bills.sort((a, b) => (a.date === b.date ? a.name.localeCompare(b.name) : a.date < b.date ? -1 : 1));
  let bal = round2(data.balance);
  const rows = bills.map((b) => {
    bal = round2(bal - b.amount);
    return { ...b, balanceAfter: bal };
  });
  const totalDue = round2(bills.reduce((s, b) => s + b.amount, 0));
  const balanceAtPaydayEve = bal;
  const cushion = round2(data.cushion || 0);
  const safeToSpend = round2(balanceAtPaydayEve - cushion);
  const lowestPoint = rows.length ? Math.min(...rows.map((r) => r.balanceAfter), data.balance) : data.balance;
  const shortfall = round2(Math.max(0, -lowestPoint));
  return {
    payday,
    daysUntil: daysBetween(today, payday),
    totalDue,
    rows,
    balanceAtPaydayEve,
    safeToSpend,
    lowestPoint: round2(lowestPoint),
    shortfall,
    cushion,
  };
}

export function forecastSummary(timeline) {
  if (!timeline.events.length) return { lowest: round2(0), highest: round2(0) };
  const values = timeline.events.map((e) => e.balanceAfter).concat(timeline.today === timeline.events[0].date ? [] : [timeline.events[0].balanceAfter - timeline.events[0].amount]);
  return {
    lowest: round2(Math.min(...values)),
    highest: round2(Math.max(...values)),
  };
}
