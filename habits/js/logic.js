/* Habits - core logic (no DOM). Works in browser and Node (for tests). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HabitsLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var APP_ID = 'habits';
  var COLORS = ['#6a5ad8', '#e0569b', '#e08a2e', '#14a06f', '#2b8ad8', '#c9a14a'];
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]; // 0 = Sunday, like Date#getDay

  function newState() { return { app: APP_ID, v: 1, habits: [] }; }

  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parse(s) { return new Date(s + 'T00:00:00'); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return ymd(d); }
  function weekday(s) { return parse(s).getDay(); }

  function newHabit(id, name, color, days, createdOn) {
    return { id: id, name: String(name).trim(), color: color || COLORS[0], days: days && days.length ? days.slice().sort() : EVERY_DAY.slice(), created: createdOn, done: {} };
  }

  function isDue(h, day) { return day >= h.created && h.days.indexOf(weekday(day)) >= 0; }
  function isDone(h, day) { return !!h.done[day]; }
  // Ticking a day before the habit was created means it really started then.
  function toggle(h, day) {
    if (h.done[day]) { delete h.done[day]; return false; }
    h.done[day] = 1;
    if (day < h.created) h.created = day;
    return true;
  }

  // Consecutive due days done, counting back from today. If today is due but
  // not ticked yet the streak is still alive (the day isn't over), so start from yesterday.
  function streak(h, today) {
    var n = 0, d = today;
    if (isDue(h, d) && !isDone(h, d)) d = addDays(d, -1);
    for (var i = 0; i < 3660 && d >= h.created; i++, d = addDays(d, -1)) {
      if (!isDue(h, d)) { if (isDone(h, d)) n++; continue; }
      if (!isDone(h, d)) break;
      n++;
    }
    return n;
  }

  function bestStreak(h, today) {
    var best = 0, run = 0;
    for (var d = h.created; d <= today; d = addDays(d, 1)) {
      if (isDone(h, d)) { run++; if (run > best) best = run; }
      else if (isDue(h, d) && d !== today) run = 0;
    }
    return best;
  }

  // Share of due days done in the last n days (today included only if ticked).
  function rate(h, today, n) {
    var due = 0, done = 0;
    for (var i = 0; i < n; i++) {
      var d = addDays(today, -i);
      if (!isDue(h, d)) continue;
      if (d === today && !isDone(h, d)) continue;
      due++; if (isDone(h, d)) done++;
    }
    return due ? Math.round((done / due) * 100) : 0;
  }

  // Calendar cells for a month: leading blanks so the 1st lands on its weekday (Mon first).
  function monthGrid(ym) {
    var first = parse(ym + '-01'), lead = (first.getDay() + 6) % 7, cells = [];
    for (var i = 0; i < lead; i++) cells.push(null);
    for (var d = ym + '-01'; d.slice(0, 7) === ym; d = addDays(d, 1)) cells.push(d);
    return cells;
  }

  function sanitize(s) {
    var out = newState();
    (s && Array.isArray(s.habits) ? s.habits : []).forEach(function (h) {
      if (!h || !String(h.name || '').trim()) return;
      var days = (Array.isArray(h.days) ? h.days : EVERY_DAY).map(Number).filter(function (x) { return x >= 0 && x <= 6; });
      var done = {};
      Object.keys(h.done || {}).forEach(function (k) { if (DATE_RE.test(k) && h.done[k]) done[k] = 1; });
      out.habits.push({
        id: String(h.id || Math.random().toString(36).slice(2)), name: String(h.name).trim().slice(0, 60),
        color: /^#[0-9a-f]{6}$/i.test(h.color) ? h.color : COLORS[0], days: days.length ? days : EVERY_DAY.slice(),
        created: DATE_RE.test(h.created) ? h.created : '2000-01-01', done: done
      });
    });
    return out;
  }

  function exportJSON(s) { return JSON.stringify(Object.assign({ exportedAt: new Date().toISOString() }, s), null, 2); }
  function importJSON(text) {
    try {
      var s = JSON.parse(text);
      if (!s || s.app !== APP_ID) return { ok: false, reason: 'notHabits' };
      return { ok: true, state: sanitize(s) };
    } catch (e) { return { ok: false, reason: 'badFile' }; }
  }

  return {
    APP_ID: APP_ID, COLORS: COLORS, EVERY_DAY: EVERY_DAY, newState: newState, ymd: ymd, addDays: addDays, weekday: weekday,
    newHabit: newHabit, isDue: isDue, isDone: isDone, toggle: toggle, streak: streak, bestStreak: bestStreak,
    rate: rate, monthGrid: monthGrid, sanitize: sanitize, exportJSON: exportJSON, importJSON: importJSON
  };
});
