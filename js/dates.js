export const DAY_MS = 86400000;

export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

export function toISO(d) {
  return d.toISOString().slice(0, 10);
}

export function todayISO() {
  const n = new Date();
  return toISO(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate(), 12)));
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / DAY_MS);
}

export function lastDayOfMonth(y, m) {
  return new Date(Date.UTC(y, m, 0, 12)).getUTCDate();
}

export function clampDay(y, m, day) {
  return Math.min(day, lastDayOfMonth(y, m));
}

export function monthDate(y, m, day) {
  return `${y}-${String(m).padStart(2, '0')}-${String(clampDay(y, m, day)).padStart(2, '0')}`;
}

export function addMonths(y, m, n) {
  const total = (y * 12 + (m - 1)) + n;
  return [Math.floor(total / 12), (total % 12) + 1];
}

export function formatDate(s, opts = {}) {
  return parseDate(s).toLocaleDateString(undefined, {
    weekday: opts.weekday ? 'short' : undefined,
    month: 'short',
    day: 'numeric',
    ...opts,
  });
}
