'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../spend/js/logic.js');

const e = (id, type, amount, cat, date, at) => ({ id, type, amount, cat, note: '', date, at: at || 0 });

test('amounts: commas and spaces are fine, junk is 0', () => {
  assert.equal(L.parseAmount('1,250.5'), 1250.5);
  assert.equal(L.parseAmount(' 300 '), 300);
  assert.equal(L.parseAmount('abc'), 0);
  assert.equal(L.parseAmount('-5'), 0);
  assert.equal(L.fmtMoney(12500, 'Rs'), 'Rs 12,500');
  assert.equal(L.fmtMoney(-40.5, 'Rs'), '-Rs 40.5');
});

test('months roll over years both ways', () => {
  assert.equal(L.addMonths('2026-12', 1), '2027-01');
  assert.equal(L.addMonths('2026-01', -1), '2025-12');
});

test('month summary: totals, left and categories by size', () => {
  const list = [e('1', 'out', 500, 'Food', '2026-12-01'), e('2', 'out', 1500, 'Bills', '2026-12-03'),
    e('3', 'in', 50000, 'Salary', '2026-12-01'), e('4', 'out', 200, 'Food', '2026-12-20'), e('5', 'out', 999, 'Food', '2026-11-30')];
  const s = L.monthSummary(list, '2026-12');
  assert.equal(s.out, 2200);
  assert.equal(s.in, 50000);
  assert.equal(s.left, 47800);
  assert.deepEqual(s.byCat, [{ cat: 'Bills', amount: 1500 }, { cat: 'Food', amount: 700 }]);
  assert.equal(s.count, 4);
});

test('days are newest first with a daily spent total', () => {
  const days = L.groupByDay([e('1', 'out', 100, 'Food', '2026-12-01', 1), e('2', 'in', 900, 'Gift', '2026-12-01', 2), e('3', 'out', 50, 'Fun', '2026-12-05')], '2026-12');
  assert.deepEqual(days.map(d => d.date), ['2026-12-05', '2026-12-01']);
  assert.equal(days[1].out, 100);
  assert.equal(days[1].items[0].id, '2');
});

test('udhaar: nets per person, ignores settled, settle clears', () => {
  const list = [
    { person: 'Ali', dir: 'gave', amount: 2000 }, { person: 'ali ', dir: 'took', amount: 500 },
    { person: 'Sara', dir: 'took', amount: 300 }, { person: 'Bilal', dir: 'gave', amount: 100, settled: true },
    { person: 'Zed', dir: 'gave', amount: 50 }, { person: 'Zed', dir: 'took', amount: 50 }
  ];
  const b = L.udhaarBalances(list);
  assert.deepEqual(b.map(p => [p.person, p.balance]), [['Ali', 1500], ['Sara', -300]]);
  assert.equal(L.settlePerson(list, 'ALI'), 2);
  assert.deepEqual(L.udhaarBalances(list).map(p => p.person), ['Sara']);
});

test('backup round-trip and bad files', () => {
  const s = L.newState();
  s.entries.push(e('1', 'out', 100, 'Food', '2026-12-01'));
  s.udhaar.push({ id: 'u', person: 'Ali', dir: 'gave', amount: 10, date: '2026-12-01' });
  const r = L.importJSON(L.exportJSON(s));
  assert.equal(r.ok, true);
  assert.equal(r.state.entries.length, 1);
  assert.equal(r.state.udhaar[0].person, 'Ali');
  assert.deepEqual(L.importJSON('{"app":"qada"}'), { ok: false, reason: 'notSpend' });
  assert.deepEqual(L.importJSON('nope'), { ok: false, reason: 'badFile' });
  const bad = L.sanitize({ entries: [{ date: 'x', amount: 5 }, { date: '2026-12-01', amount: 0 }], udhaar: [{ person: '', amount: 5 }] });
  assert.equal(bad.entries.length + bad.udhaar.length, 0);
});
