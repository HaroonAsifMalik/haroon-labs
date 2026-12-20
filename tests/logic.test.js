'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../qada/js/logic.js');

const D = '2026-12-20';
function fresh(total) {
  const s = L.newState();
  L.PRAYERS.forEach(p => { s.totals[p] = total; });
  return s;
}

test('setup: baligh 15, age 26 -> 11 years x 354 days, 6 prayers/day', () => {
  const c = L.calcSetup({ baligh: 15, age: 26, yearsPrayed: 0 });
  assert.equal(c.missedYears, 11);
  assert.equal(c.days, 3894);
  L.PRAYERS.forEach(p => assert.equal(c.totals[p], 3894));
  assert.equal(Object.values(c.totals).reduce((a, b) => a + b, 0), 23364);
});

test('setup: years prayed are subtracted', () => {
  assert.equal(L.calcSetup({ baligh: 15, age: 26, yearsPrayed: 2 }).days, 9 * 354);
  assert.equal(L.calcSetup({ baligh: 15, age: 26, yearsPrayed: 2.5 }).days, 3009);
});

test('setup: unsure leans higher', () => {
  const sure = L.calcSetup({ baligh: 15, age: 26, yearsPrayed: 2.5, unsure: false });
  const unsure = L.calcSetup({ baligh: 15, age: 26, yearsPrayed: 2.5, unsure: true });
  assert.ok(unsure.days > sure.days);
  assert.equal(unsure.days, 9 * 354);
});

test('setup: edge cases never go negative', () => {
  assert.equal(L.calcSetup({ baligh: 15, age: 15 }).days, 0);
  assert.equal(L.calcSetup({ baligh: 20, age: 15 }).days, 0);
  assert.equal(L.calcSetup({ baligh: 15, age: 26, yearsPrayed: 50 }).days, 0);
  assert.equal(L.calcSetup({ baligh: 'x', age: 'y' }).days, 0);
});

test('+1 reduces remaining and counts for today', () => {
  const s = fresh(10);
  assert.equal(L.logQada(s, D, 'fajr', 1).ok, true);
  assert.equal(L.summary(s).per.fajr.remaining, 9);
  assert.equal(L.dayTotal(s, D), 1);
  assert.equal(L.summary(s).done, 1);
});

test('+1 is blocked when a prayer is finished', () => {
  const s = fresh(1);
  assert.equal(L.logQada(s, D, 'asr', 1).ok, true);
  const r = L.logQada(s, D, 'asr', 1);
  assert.deepEqual(r, { ok: false, reason: 'complete' });
  assert.equal(L.summary(s).per.asr.remaining, 0);
});

test('-1 only works if something was logged that day', () => {
  const s = fresh(10);
  assert.equal(L.logQada(s, D, 'isha', -1).ok, false);
  L.logQada(s, D, 'isha', 1);
  assert.equal(L.logQada(s, D, 'isha', -1).ok, true);
  assert.equal(L.summary(s).per.isha.remaining, 10);
  assert.equal(L.dayTotal(s, D), 0);
  assert.equal(Object.keys(s.days).length, 0);
});

test('undo reverses +1 and -1 exactly, in order', () => {
  const s = fresh(10);
  L.logQada(s, D, 'fajr', 1);
  L.logQada(s, D, 'zuhr', 1);
  L.logQada(s, D, 'zuhr', -1);
  const before = JSON.stringify(s.days);
  L.logQada(s, D, 'witr', 1);
  L.undo(s);
  assert.equal(JSON.stringify(s.days), before);
  L.undo(s); // undoes the -1 -> zuhr back to 1
  assert.equal(s.days[D][1], 1);
  L.undo(s); // undoes zuhr +1
  L.undo(s); // undoes fajr +1
  assert.equal(L.summary(s).done, 0);
  assert.equal(L.undo(s), null);
});

test('undo list is capped', () => {
  const s = fresh(1000);
  for (let i = 0; i < 150; i++) L.logQada(s, D, 'fajr', 1);
  assert.equal(s.undo.length, L.UNDO_LIMIT);
});

test('already-made-up base counts as done', () => {
  const s = fresh(100);
  s.base.fajr = 40;
  L.logQada(s, D, 'fajr', 1);
  assert.equal(L.summary(s).per.fajr.remaining, 59);
});

test('percent never shows 100 until truly complete', () => {
  const s = fresh(10000);
  s.base.fajr = 9999; // 9999 of 60000 total, tiny
  const sum = L.summary(s);
  assert.notEqual(L.fmtPct(sum.pct, sum.complete), '100');
  assert.equal(L.fmtPct(99.99, false), '99.9');
  assert.equal(L.fmtPct(100, true), '100');
  assert.equal(L.fmtPct(12.5, false), '12.5');
});

test('current prayers toggle on and off', () => {
  const s = L.newState();
  assert.equal(L.toggleCurrent(s, D, 'maghrib'), true);
  assert.equal(L.currentTicks(s, D)[3], true);
  assert.equal(L.toggleCurrent(s, D, 'maghrib'), false);
  assert.deepEqual(s.current, {});
  L.toggleCurrent(s, D, 'witr');
  assert.deepEqual(L.currentTicks(s, D), [false, false, false, false, false, true]);
});

test('streak: counts consecutive days; today not yet done keeps it alive', () => {
  const s = fresh(1000);
  ['2026-12-17', '2026-12-18', '2026-12-19'].forEach(d => L.logQada(s, d, 'fajr', 1));
  assert.deepEqual(L.streak(s, D), { current: 3, best: 3 });
  L.logQada(s, D, 'fajr', 1);
  assert.equal(L.streak(s, D).current, 4);
});

test('streak: a gap resets current but keeps best', () => {
  const s = fresh(1000);
  ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-18'].forEach(d => L.logQada(s, d, 'asr', 1));
  assert.deepEqual(L.streak(s, D), { current: 0, best: 3 });
});

test('avg pace: uses days before today, up to 30 days', () => {
  const s = fresh(1000);
  // 10 days ago to yesterday: 6 per day for 10 days
  for (let i = 10; i >= 1; i--) {
    const d = L.addDays(D, -i);
    L.PRAYERS.forEach(p => L.logQada(s, d, p, 1));
  }
  assert.equal(L.avgPace(s, D), 6);
  L.logQada(s, D, 'fajr', 1); // today's partial day must not drag the average
  assert.equal(L.avgPace(s, D), 6);
});

test('avg pace: first day uses today; no data is 0', () => {
  const s = fresh(1000);
  assert.equal(L.avgPace(s, D), 0);
  L.logQada(s, D, 'fajr', 1);
  L.logQada(s, D, 'zuhr', 1);
  assert.equal(L.avgPace(s, D), 2);
});

test('finish estimate', () => {
  const e = L.finishEstimate(600, 6, D);
  assert.equal(e.days, 100);
  assert.equal(e.date, '2027-03-30');
  assert.equal(L.finishEstimate(601, 6, D).days, 101);
  assert.equal(L.finishEstimate(0, 6, D).done, true);
  assert.equal(L.finishEstimate(10, 0, D), null);
  assert.equal(L.finishEstimate(10, 0.0000001, D).tooFar, true);
});

test('scenarios: 1, 2 and 3 days worth a day (slowest prayer decides)', () => {
  const s = fresh(3894);
  const sc = L.scenarios(s, D);
  assert.deepEqual(sc.map(x => x.est.days), [3894, 1947, 1298]);
  assert.deepEqual(sc.map(x => x.perDay), [6, 12, 18]);
  s.base.witr = 3000; // witr nearly done, others unchanged -> max still 3894
  assert.equal(L.scenarios(s, D)[0].est.days, 3894);
  L.PRAYERS.forEach(p => { s.base[p] = 3800; });
  assert.equal(L.scenarios(s, D)[0].est.days, 94);
});

test('splitDuration', () => {
  assert.deepEqual(L.splitDuration(3894), { years: 10, months: 8, days: 4 });
  assert.deepEqual(L.splitDuration(20), { years: 0, months: 0, days: 20 });
});

test('goal status', () => {
  const s = fresh(100);
  s.goal = 3;
  assert.equal(L.goalStatus(s, D, 9).state, 'ontrack');
  assert.equal(L.goalStatus(s, D, 18).state, 'behind');
  assert.equal(L.goalStatus(s, D, 18).left, 3);
  for (let i = 0; i < 3; i++) L.logQada(s, D, 'fajr', 1);
  assert.equal(L.goalStatus(s, D, 18).state, 'met');
  s.goal = 0;
  assert.equal(L.goalStatus(s, D, 18).state, 'off');
});

test('weekly data covers 7 days ending on the given date', () => {
  const s = fresh(100);
  L.logQada(s, D, 'asr', 1);
  L.logQada(s, L.addDays(D, -6), 'asr', 1);
  const w = L.week(s, D);
  assert.equal(w.length, 7);
  assert.equal(w[6].date, D);
  assert.equal(w[0].date, '2026-12-14');
  assert.equal(w[6].total, 1);
  assert.equal(w[0].total, 1);
});

test('date helpers cross month/year/leap boundaries', () => {
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(L.diffDays('2026-01-01', '2026-12-31'), 364);
  assert.equal(L.validDate('2026-02-30'), false);
});

test('backup: JSON and code round-trip exactly', () => {
  const s = fresh(3894);
  s.setup = { baligh: 15, age: 26, yearsPrayed: 0, missedYears: 11, unsure: false, createdAt: D };
  s.settings = { lang: 'ur', theme: 'dark' };
  s.base.fajr = 12;
  L.logQada(s, D, 'fajr', 1);
  L.logQada(s, '2026-12-19', 'witr', 1);
  L.toggleCurrent(s, D, 'isha');
  const expected = Object.assign({}, s, { undo: [] });

  const a = L.importJSON(L.exportJSON(s));
  assert.equal(a.ok, true);
  assert.deepEqual(a.state, expected);

  const code = L.toBackupCode(s);
  assert.ok(code.startsWith('QADA1:'));
  const b = L.fromBackupCode('  ' + code.slice(0, 20) + '\n' + code.slice(20) + '  ');
  assert.equal(b.ok, true);
  assert.deepEqual(b.state, expected);
});

test('import rejects junk and cleans bad values', () => {
  assert.equal(L.importJSON('not json').ok, false);
  assert.equal(L.importJSON('{"hello":1}').ok, false);
  assert.equal(L.fromBackupCode('hello').ok, false);
  assert.equal(L.fromBackupCode('QADA1:@@@').ok, false);
  const r = L.sanitize({
    app: 'qada-salah-tracker', totals: { fajr: -5, zuhr: 'abc', asr: 12.6 }, goal: 99999,
    days: { '2026-02-30': [1, 1, 1, 1, 1, 1], '2026-12-20': [1, 2, 3], '2026-12-19': [1, -4, 0, 0, 0, 0] },
    settings: { lang: 'fr', theme: 'pink' }
  });
  assert.equal(r.ok, true);
  assert.equal(r.state.totals.fajr, 0);
  assert.equal(r.state.totals.zuhr, 0);
  assert.equal(r.state.totals.asr, 13);
  assert.equal(r.state.goal, 1000);
  assert.deepEqual(Object.keys(r.state.days), ['2026-12-19']);
  assert.deepEqual(r.state.days['2026-12-19'], [1, 0, 0, 0, 0, 0]);
  assert.equal(r.state.settings.lang, 'en');
  assert.equal(r.state.settings.theme, 'system');
});

test('large history is fine (23,364 prayers)', () => {
  const s = fresh(3894);
  for (let i = 0; i < 3894; i++) L.logQada(s, L.addDays('2015-01-01', i), 'fajr', 1);
  assert.equal(L.summary(s).per.fajr.remaining, 0);
  const code = L.toBackupCode(s);
  assert.equal(L.fromBackupCode(code).ok, true);
});
