import test from 'node:test';
import assert from 'node:assert/strict';
import { nextPaycheck, billOccurrencesIn, buildTimeline, paycycleSummary } from '../js/projection.js';
import { lastDayOfMonth } from '../js/dates.js';

test('weekly paycheck advances from anchor', () => {
  const p = { frequency: 'weekly', amount: 500, anchorDate: '2025-06-06' };
  assert.equal(nextPaycheck('2025-06-06', p), '2025-06-13');
  assert.equal(nextPaycheck('2025-06-08', p), '2025-06-13');
  assert.equal(nextPaycheck('2025-06-13', p), '2025-06-20');
});

test('biweekly paycheck', () => {
  const p = { frequency: 'biweekly', amount: 1500, anchorDate: '2025-06-06' };
  assert.equal(nextPaycheck('2025-06-09', p), '2025-06-20');
  assert.equal(nextPaycheck('2025-06-20', p), '2025-07-04');
});

test('monthly paycheck clamps to month end', () => {
  const p = { frequency: 'monthly', amount: 2000, dayOfMonth: 31 };
  assert.equal(nextPaycheck('2025-01-31', p), '2025-02-28');
  assert.equal(nextPaycheck('2025-02-28', p), '2025-03-31');
  const p15 = { frequency: 'monthly', amount: 2000, dayOfMonth: 15 };
  assert.equal(nextPaycheck('2025-06-01', p15), '2025-06-15');
});

test('semimonthly paycheck picks first of the two days', () => {
  const p = { frequency: 'semimonthly', amount: 1000, day1: 15, day2: 30 };
  assert.equal(nextPaycheck('2025-06-10', p), '2025-06-15');
  assert.equal(nextPaycheck('2025-06-15', p), '2025-06-30');
  assert.equal(nextPaycheck('2025-06-30', p), '2025-07-15');
  const pEnd = { frequency: 'semimonthly', amount: 1000, day1: 15, day2: 31 };
  assert.equal(nextPaycheck('2025-02-15', pEnd), '2025-02-28');
});

test('bill occurrences: monthly due day', () => {
  const bill = { frequency: 'monthly', dueDay: 15 };
  assert.deepEqual(billOccurrencesIn(bill, '2025-06-10', '2025-06-28'), ['2025-06-15']);
  assert.deepEqual(billOccurrencesIn(bill, '2025-06-10', '2025-07-03'), ['2025-06-15']);
  assert.deepEqual(billOccurrencesIn({ frequency: 'monthly', dueDay: 1 }, '2025-06-10', '2025-07-03'), ['2025-07-01']);
});

test('bill occurrences: monthly due day 31 clamps in short months', () => {
  const bill = { frequency: 'monthly', dueDay: 31 };
  assert.deepEqual(billOccurrencesIn(bill, '2025-01-15', '2025-03-05'), ['2025-01-31', '2025-02-28']);
});

test('bill occurrences: weekly and biweekly anchors', () => {
  const weekly = { frequency: 'weekly', anchorDate: '2025-06-02' };
  assert.deepEqual(billOccurrencesIn(weekly, '2025-06-02', '2025-06-20'), ['2025-06-09', '2025-06-16']);
  const biweekly = { frequency: 'biweekly', anchorDate: '2025-06-02' };
  assert.deepEqual(billOccurrencesIn(biweekly, '2025-06-02', '2025-07-01'), ['2025-06-16', '2025-06-30']);
});

test('bill occurrences: one time', () => {
  const bill = { frequency: 'once', date: '2025-06-18' };
  assert.deepEqual(billOccurrencesIn(bill, '2025-06-10', '2025-06-20'), ['2025-06-18']);
  assert.deepEqual(billOccurrencesIn(bill, '2025-06-20', '2025-06-25'), []);
});

test('buildTimeline orders paycheck before bills on the same day', () => {
  const data = {
    balance: 100,
    paycheck: { frequency: 'monthly', amount: 500, dayOfMonth: 15 },
    bills: [{ id: 'b1', name: 'Rent share', amount: 200, frequency: 'monthly', dueDay: 15 }],
  };
  const t = buildTimeline(data, '2025-06-10', 30);
  const sameDay = t.events.filter((e) => e.date === '2025-06-15');
  assert.equal(sameDay[0].type, 'paycheck');
  assert.equal(sameDay[1].type, 'bill');
  const billEvent = sameDay[1];
  assert.equal(billEvent.balanceAfter, 400);
});

test('paycycleSummary flags a shortfall', () => {
  const data = {
    balance: 300,
    cushion: 0,
    paycheck: { frequency: 'monthly', amount: 1500, dayOfMonth: 28 },
    bills: [
      { id: 'b1', name: 'Rent', amount: 800, frequency: 'monthly', dueDay: 20 },
      { id: 'b2', name: 'Power', amount: 90, frequency: 'monthly', dueDay: 22 },
    ],
  };
  const s = paycycleSummary(data, '2025-06-10');
  assert.equal(s.payday, '2025-06-28');
  assert.equal(s.totalDue, 890);
  assert.equal(s.balanceAtPaydayEve, -590);
  assert.equal(s.shortfall, 590);
});

test('paycycleSummary computes safe to spend with cushion', () => {
  const data = {
    balance: 1000,
    cushion: 100,
    paycheck: { frequency: 'monthly', amount: 1500, dayOfMonth: 28 },
    bills: [{ id: 'b1', name: 'Rent', amount: 800, frequency: 'monthly', dueDay: 20 }],
  };
  const s = paycycleSummary(data, '2025-06-10');
  assert.equal(s.balanceAtPaydayEve, 200);
  assert.equal(s.safeToSpend, 100);
  assert.equal(s.shortfall, 0);
});

test('bills due on payday are covered by the paycheck, not current balance', () => {
  const data = {
    balance: 100,
    cushion: 0,
    paycheck: { frequency: 'monthly', amount: 1500, dayOfMonth: 20 },
    bills: [{ id: 'b1', name: 'Streaming', amount: 15, frequency: 'monthly', dueDay: 20 }],
  };
  const s = paycycleSummary(data, '2025-06-10');
  assert.equal(s.totalDue, 0);
  assert.equal(s.rows.length, 0);
  assert.equal(s.balanceAtPaydayEve, 100);
});

test('lastDayOfMonth handles leap years', () => {
  assert.equal(lastDayOfMonth(2024, 2), 29);
  assert.equal(lastDayOfMonth(2025, 2), 28);
});
