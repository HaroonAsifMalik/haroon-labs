'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../habits/js/logic.js');

const T = '2026-12-24'; // a Thursday
function habit(days, created) { return L.newHabit('h', 'Walk', null, days, created || '2026-12-01'); }
function tick(h, ...ds) { ds.forEach(d => { h.done[d] = 1; }); return h; }

test('dates and weekdays', () => {
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(L.weekday(T), 4);
});

test('toggle ticks and unticks', () => {
  const h = habit();
  assert.equal(L.toggle(h, T), true);
  assert.equal(L.isDone(h, T), true);
  assert.equal(L.toggle(h, T), false);
  assert.equal(L.isDone(h, T), false);
});

test('streak: today not ticked yet keeps yesterday\'s streak alive', () => {
  const h = tick(habit(), '2026-12-21', '2026-12-22', '2026-12-23');
  assert.equal(L.streak(h, T), 3);
  tick(h, T);
  assert.equal(L.streak(h, T), 4);
});

test('streak: a missed due day breaks it', () => {
  const h = tick(habit(), '2026-12-20', '2026-12-22', '2026-12-23');
  assert.equal(L.streak(h, T), 2);
});

test('streak: days not scheduled are skipped, not counted as misses', () => {
  // Weekdays only: Fri 18, Mon 21 .. Thu 24. Sat/Sun 19-20 are off.
  const h = tick(habit([1, 2, 3, 4, 5]), '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', T);
  assert.equal(L.streak(h, T), 5);
  assert.equal(L.isDue(h, '2026-12-19'), false);
});

test('nothing before the habit was created counts', () => {
  const h = habit(null, '2026-12-23');
  assert.equal(L.isDue(h, '2026-12-22'), false);
  assert.equal(L.streak(h, T), 0);
  assert.equal(L.rate(h, T, 30), 0);
});

test('ticking a day before creation moves the start back', () => {
  const h = habit(null, T);
  L.toggle(h, '2026-12-22'); L.toggle(h, '2026-12-23');
  assert.equal(h.created, '2026-12-22');
  assert.equal(L.streak(h, T), 2);
});

test('best streak and 30-day rate', () => {
  const h = tick(habit(null, '2026-12-15'), '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-20', '2026-12-21');
  assert.equal(L.bestStreak(h, T), 4);
  // Due Dec 15..23 (today unticked is ignored) = 9 days, 6 done.
  assert.equal(L.rate(h, T, 30), 67);
});

test('month grid starts on Monday', () => {
  const g = L.monthGrid('2026-12'); // Dec 1 2026 is a Tuesday -> 1 blank (Mon first)
  assert.equal(g[0], null);
  assert.equal(g[1], '2026-12-01');
  assert.equal(g.filter(Boolean).length, 31);
});

test('backup round-trip and bad files', () => {
  const s = L.newState();
  s.habits.push(tick(habit([1, 3]), T));
  const r = L.importJSON(L.exportJSON(s));
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.habits[0].days, [1, 3]);
  assert.equal(r.state.habits[0].done[T], 1);
  assert.deepEqual(L.importJSON('{"app":"spend"}'), { ok: false, reason: 'notHabits' });
  assert.equal(L.sanitize({ habits: [{ name: ' ' }, { name: 'X', days: [9], done: { bad: 1 } }] }).habits[0].days.length, 7);
});
