/* Qada Salah Tracker - core logic (no DOM). Works in browser and Node (for tests). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QadaLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PRAYERS = ['fajr', 'zuhr', 'asr', 'maghrib', 'isha', 'witr'];
  var RAKAHS = { fajr: 2, zuhr: 4, asr: 4, maghrib: 3, isha: 4, witr: 3 };
  var DAYS_PER_YEAR = 354; // lunar year
  var UNDO_LIMIT = 100;
  var CODE_PREFIX = 'QADA1:';
  var APP_ID = 'qada-salah-tracker';
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var MAX_DAYS_AHEAD = 36500; // ~100 years

  /* ---------- small helpers ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function num(v, def) { var n = Number(v); return isFinite(n) && v !== '' && v !== null ? n : def; }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function int(v, lo, hi, def) { return Math.round(clamp(num(v, def), lo, hi)); }
  function zeroObj() { var o = {}; PRAYERS.forEach(function (p) { o[p] = 0; }); return o; }
  function zeroArr() { return [0, 0, 0, 0, 0, 0]; }

  /* ---------- dates (YYYY-MM-DD strings, calendar math in UTC so DST never matters) ---------- */
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function toUTC(key) { var p = key.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
  function fromUTC(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function addDays(key, n) { return fromUTC(toUTC(key) + n * 86400000); }
  function diffDays(a, b) { return Math.round((toUTC(b) - toUTC(a)) / 86400000); } // b - a
  function validDate(key) { return typeof key === 'string' && DATE_RE.test(key) && fromUTC(toUTC(key)) === key; }

  /* ---------- state ---------- */
  function newState() {
    return {
      app: APP_ID,
      v: 1,
      setup: null,          // { baligh, age, yearsPrayed, missedYears, unsure, createdAt }
      totals: zeroObj(),    // total qada owed per prayer (editable)
      base: zeroObj(),      // already made up before using the app
      goal: 3,              // daily qada target (0 = off)
      days: {},             // 'YYYY-MM-DD' -> [fajr,zuhr,asr,maghrib,isha,witr] qada done that day
      current: {},          // 'YYYY-MM-DD' -> bitmask of current prayers ticked
      undo: [],             // [{d, p, n}] most recent last
      settings: { lang: 'en', theme: 'system' }
    };
  }

  /* ---------- setup maths ---------- */
  // Days are counted at 354 per lunar year. If unsure, lean higher:
  // credit fewer prayed years (round down) and round missed years up.
  function calcSetup(o) {
    var baligh = num(o.baligh, 15);
    var age = num(o.age, 0);
    var since = Math.max(0, age - baligh);
    var prayed = clamp(num(o.yearsPrayed, 0), 0, since);
    var missed;
    if (o.unsure) {
      prayed = Math.floor(prayed);
      missed = Math.ceil(since - prayed);
    } else {
      missed = since - prayed;
    }
    missed = Math.max(0, Math.round(missed * 100) / 100);
    var days = Math.round(missed * DAYS_PER_YEAR);
    var totals = {};
    PRAYERS.forEach(function (p) { totals[p] = days; });
    return { yearsSince: since, yearsPrayed: prayed, missedYears: missed, days: days, totals: totals };
  }

  /* ---------- counting ---------- */
  function dayArr(s, date) { return s.days[date] || null; }
  function dayTotal(s, date) {
    var a = s.days[date];
    return a ? a.reduce(function (x, y) { return x + y; }, 0) : 0;
  }
  function loggedCount(s, p) {
    var i = PRAYERS.indexOf(p), sum = 0;
    for (var k in s.days) sum += s.days[k][i];
    return sum;
  }
  function doneCount(s, p) { return s.base[p] + loggedCount(s, p); }

  function summary(s) {
    var total = 0, done = 0, remaining = 0, per = {};
    PRAYERS.forEach(function (p) {
      var t = s.totals[p], d = doneCount(s, p), r = Math.max(0, t - d), dd = Math.min(d, t);
      per[p] = { total: t, done: d, remaining: r, pct: t > 0 ? Math.min(100, dd / t * 100) : 0 };
      total += t; done += dd; remaining += r;
    });
    return {
      total: total, done: done, remaining: remaining, per: per,
      pct: total > 0 ? done / total * 100 : 0,
      complete: total > 0 && remaining === 0
    };
  }
  // Show percent to one decimal without ever rounding 99.99 up to 100.
  function fmtPct(pct, complete) {
    if (complete) return '100';
    var v = Math.floor(pct * 10) / 10;
    return (v % 1 === 0) ? String(v) : v.toFixed(1);
  }

  /* ---------- logging qada ---------- */
  function logQada(s, date, p, delta) {
    var i = PRAYERS.indexOf(p);
    if (i < 0 || !validDate(date) || (delta !== 1 && delta !== -1)) return { ok: false, reason: 'invalid' };
    var arr = s.days[date];
    if (delta === 1) {
      if (s.totals[p] - doneCount(s, p) <= 0) return { ok: false, reason: 'complete' };
    } else if (!arr || arr[i] <= 0) {
      return { ok: false, reason: 'nothing' };
    }
    if (!arr) arr = s.days[date] = zeroArr();
    arr[i] += delta;
    if (arr.every(function (x) { return x === 0; })) delete s.days[date];
    s.undo.push({ d: date, p: p, n: delta });
    if (s.undo.length > UNDO_LIMIT) s.undo.splice(0, s.undo.length - UNDO_LIMIT);
    return { ok: true };
  }

  function undo(s) {
    var e = s.undo.pop();
    if (!e) return null;
    var i = PRAYERS.indexOf(e.p);
    var arr = s.days[e.d] || (s.days[e.d] = zeroArr());
    arr[i] = Math.max(0, arr[i] - e.n);
    if (arr.every(function (x) { return x === 0; })) delete s.days[e.d];
    return e;
  }

  /* ---------- current (daily) prayers ---------- */
  function toggleCurrent(s, date, p) {
    var i = PRAYERS.indexOf(p);
    if (i < 0 || !validDate(date)) return false;
    var m = (s.current[date] || 0) ^ (1 << i);
    if (m === 0) delete s.current[date]; else s.current[date] = m;
    return !!(m & (1 << i));
  }
  function currentTicks(s, date) {
    var m = s.current[date] || 0;
    return PRAYERS.map(function (_, i) { return !!(m & (1 << i)); });
  }

  /* ---------- streak, pace, estimates ---------- */
  function qadaDates(s) {
    return Object.keys(s.days).filter(function (k) { return dayTotal(s, k) > 0; }).sort();
  }
  // Days in a row with at least one qada. Today not yet done does not break it.
  function streak(s, today) {
    var keys = qadaDates(s), set = {};
    keys.forEach(function (k) { set[k] = true; });
    var cur = 0, d = set[today] ? today : addDays(today, -1);
    while (set[d]) { cur++; d = addDays(d, -1); }
    var best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      run = (prev && diffDays(prev, k) === 1) ? run + 1 : 1;
      if (run > best) best = run;
      prev = k;
    });
    return { current: cur, best: best };
  }

  // Average qada per day over up to the last 30 days before today.
  // If today is the very first day of logging, use today's count.
  function avgPace(s, today, windowDays) {
    windowDays = windowDays || 30;
    var keys = qadaDates(s);
    if (!keys.length) return 0;
    var first = keys[0];
    if (first >= today) return dayTotal(s, today);
    var from = first > addDays(today, -windowDays) ? first : addDays(today, -windowDays);
    var to = addDays(today, -1);
    var span = diffDays(from, to) + 1, sum = 0;
    for (var i = 0; i < span; i++) sum += dayTotal(s, addDays(from, i));
    return sum / span;
  }

  // How long to finish `remaining` prayers at `perDay` per day.
  function finishEstimate(remaining, perDay, today) {
    if (remaining <= 0) return { done: true, days: 0, date: today, tooFar: false };
    if (!(perDay > 0)) return null;
    var days = Math.ceil(remaining / perDay);
    if (days > MAX_DAYS_AHEAD) return { done: false, days: days, date: null, tooFar: true };
    return { done: false, days: days, date: addDays(today, days), tooFar: false };
  }

  // "k day's worth" = k of every prayer each day, so the slowest prayer decides.
  function scenarios(s, today) {
    var sum = summary(s);
    var maxRem = Math.max.apply(null, PRAYERS.map(function (p) { return sum.per[p].remaining; }));
    return [1, 2, 3].map(function (k) {
      var e = finishEstimate(maxRem, k, today);
      return { k: k, perDay: k * PRAYERS.length, est: e };
    });
  }

  function splitDuration(days) {
    var y = Math.floor(days / 365), r = days - y * 365;
    var m = Math.floor(r / 30), d = r - m * 30;
    return { years: y, months: m, days: d };
  }

  /* ---------- daily goal ---------- */
  function goalStatus(s, today, hour) {
    var goal = s.goal | 0;
    var sum = summary(s);
    if (sum.complete) return { state: 'complete', goal: goal, done: dayTotal(s, today), left: 0 };
    if (goal <= 0) return { state: 'off', goal: 0, done: dayTotal(s, today), left: 0 };
    var done = dayTotal(s, today);
    if (done >= goal) return { state: 'met', goal: goal, done: done, left: 0 };
    return { state: hour >= 16 ? 'behind' : 'ontrack', goal: goal, done: done, left: goal - done };
  }

  /* ---------- weekly chart data ---------- */
  function week(s, endDate) {
    var out = [];
    for (var i = 6; i >= 0; i--) {
      var d = addDays(endDate, -i);
      out.push({ date: d, total: dayTotal(s, d), per: (s.days[d] || zeroArr()).slice() });
    }
    return out;
  }

  /* ---------- import / export ---------- */
  function sanitize(obj) {
    if (!obj || typeof obj !== 'object' || obj.app !== APP_ID) return { ok: false, error: 'format' };
    var s = newState();
    PRAYERS.forEach(function (p) {
      s.totals[p] = int(obj.totals && obj.totals[p], 0, 10000000, 0);
      s.base[p] = int(obj.base && obj.base[p], 0, 10000000, 0);
    });
    s.goal = int(obj.goal, 0, 1000, 3);
    if (obj.days && typeof obj.days === 'object') {
      Object.keys(obj.days).forEach(function (k) {
        var a = obj.days[k];
        if (!validDate(k) || !Array.isArray(a) || a.length !== 6) return;
        var arr = a.map(function (x) { return int(x, 0, 100000, 0); });
        if (arr.some(function (x) { return x > 0; })) s.days[k] = arr;
      });
    }
    if (obj.current && typeof obj.current === 'object') {
      Object.keys(obj.current).forEach(function (k) {
        var m = int(obj.current[k], 0, 63, 0);
        if (validDate(k) && m > 0) s.current[k] = m;
      });
    }
    var st = obj.settings || {};
    s.settings.lang = st.lang === 'ur' ? 'ur' : 'en';
    s.settings.theme = (st.theme === 'light' || st.theme === 'dark') ? st.theme : 'system';
    if (obj.setup && typeof obj.setup === 'object') {
      var u = obj.setup;
      s.setup = {
        baligh: clamp(num(u.baligh, 15), 0, 100),
        age: clamp(num(u.age, 0), 0, 150),
        yearsPrayed: clamp(num(u.yearsPrayed, 0), 0, 150),
        missedYears: clamp(num(u.missedYears, 0), 0, 150),
        unsure: !!u.unsure,
        createdAt: validDate(u.createdAt) ? u.createdAt : null
      };
    }
    return { ok: true, state: s };
  }

  function exportJSON(s) {
    var o = JSON.parse(JSON.stringify(s));
    o.undo = [];
    o.exportedAt = new Date().toISOString();
    return JSON.stringify(o, null, 2);
  }
  function importJSON(text) {
    try { return sanitize(JSON.parse(text)); } catch (e) { return { ok: false, error: 'parse' }; }
  }

  function b64enc(str) {
    var bytes = new TextEncoder().encode(str), bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64dec(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function toBackupCode(s) {
    var o = JSON.parse(JSON.stringify(s));
    o.undo = [];
    return CODE_PREFIX + b64enc(JSON.stringify(o));
  }
  function fromBackupCode(code) {
    var c = String(code || '').replace(/\s+/g, '');
    if (c.indexOf(CODE_PREFIX) !== 0) return { ok: false, error: 'format' };
    try { return importJSON(b64dec(c.slice(CODE_PREFIX.length))); } catch (e) { return { ok: false, error: 'parse' }; }
  }

  return {
    PRAYERS: PRAYERS, RAKAHS: RAKAHS, DAYS_PER_YEAR: DAYS_PER_YEAR, UNDO_LIMIT: UNDO_LIMIT,
    ymd: ymd, addDays: addDays, diffDays: diffDays, validDate: validDate,
    newState: newState, calcSetup: calcSetup,
    dayTotal: dayTotal, loggedCount: loggedCount, doneCount: doneCount, summary: summary, fmtPct: fmtPct,
    logQada: logQada, undo: undo, toggleCurrent: toggleCurrent, currentTicks: currentTicks,
    qadaDates: qadaDates, streak: streak, avgPace: avgPace, finishEstimate: finishEstimate,
    scenarios: scenarios, splitDuration: splitDuration, goalStatus: goalStatus, week: week,
    sanitize: sanitize, exportJSON: exportJSON, importJSON: importJSON,
    toBackupCode: toBackupCode, fromBackupCode: fromBackupCode
  };
});
