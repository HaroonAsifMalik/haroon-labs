/* Spend - core logic (no DOM). Works in browser and Node (for tests). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SpendLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var APP_ID = 'spend';
  var OUT_CATS = ['Food', 'Groceries', 'Transport', 'Bills', 'Shopping', 'Health', 'Family', 'Fun', 'Other'];
  var IN_CATS = ['Salary', 'Freelance', 'Gift', 'Other'];
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function newState() { return { app: APP_ID, v: 1, currency: 'Rs', entries: [], udhaar: [] }; }

  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function monthOf(date) { return String(date).slice(0, 7); }
  function addMonths(ym, n) {
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + String(m + 1).padStart(2, '0');
  }

  // "1,250.5" -> 1250.5; anything not a positive number -> 0
  function parseAmount(s) {
    var n = Number(String(s == null ? '' : s).replace(/[,\s]/g, ''));
    return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }

  function fmtMoney(n, cur) {
    var v = Math.abs(Number(n) || 0);
    var s = v.toLocaleString('en-US', { maximumFractionDigits: v % 1 ? 2 : 0 });
    return (n < 0 ? '-' : '') + (cur ? cur + ' ' : '') + s;
  }

  function monthSummary(entries, ym) {
    var out = 0, inn = 0, cats = {}, list = [];
    entries.forEach(function (e) {
      if (monthOf(e.date) !== ym) return;
      list.push(e);
      if (e.type === 'in') { inn += e.amount; return; }
      out += e.amount;
      cats[e.cat] = (cats[e.cat] || 0) + e.amount;
    });
    var byCat = Object.keys(cats).map(function (c) { return { cat: c, amount: cats[c] }; })
      .sort(function (a, b) { return b.amount - a.amount; });
    return { out: round(out), in: round(inn), left: round(inn - out), byCat: byCat, count: list.length };
  }

  // Newest day first; within a day, newest entry first.
  function groupByDay(entries, ym) {
    var days = {};
    entries.forEach(function (e) {
      if (ym && monthOf(e.date) !== ym) return;
      (days[e.date] = days[e.date] || []).push(e);
    });
    return Object.keys(days).sort().reverse().map(function (d) {
      var items = days[d].sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
      var out = items.reduce(function (s, e) { return s + (e.type === 'in' ? 0 : e.amount); }, 0);
      return { date: d, items: items, out: round(out) };
    });
  }

  // Positive balance: they owe you. Negative: you owe them.
  function udhaarBalances(list) {
    var people = {};
    list.forEach(function (u) {
      if (u.settled) return;
      var key = u.person.trim().toLowerCase();
      var p = people[key] = people[key] || { person: u.person.trim(), balance: 0, items: [] };
      p.balance += u.dir === 'gave' ? u.amount : -u.amount;
      p.items.push(u);
    });
    return Object.keys(people).map(function (k) { people[k].balance = round(people[k].balance); return people[k]; })
      .filter(function (p) { return p.balance !== 0; })
      .sort(function (a, b) { return Math.abs(b.balance) - Math.abs(a.balance); });
  }

  function settlePerson(list, person) {
    var key = person.trim().toLowerCase(), n = 0;
    list.forEach(function (u) { if (!u.settled && u.person.trim().toLowerCase() === key) { u.settled = true; n++; } });
    return n;
  }

  function round(n) { return Math.round(n * 100) / 100; }

  // Keep only well-formed records so a bad backup file can't break the app.
  function sanitize(s) {
    var out = newState();
    if (!s || typeof s !== 'object') return out;
    if (typeof s.currency === 'string') out.currency = s.currency.slice(0, 6);
    (Array.isArray(s.entries) ? s.entries : []).forEach(function (e) {
      if (!e || !DATE_RE.test(e.date) || !(parseAmount(e.amount) > 0)) return;
      out.entries.push({
        id: String(e.id || Math.random().toString(36).slice(2)), type: e.type === 'in' ? 'in' : 'out',
        amount: parseAmount(e.amount), cat: String(e.cat || 'Other').slice(0, 40),
        note: String(e.note || '').slice(0, 200), date: e.date, at: Number(e.at) || 0
      });
    });
    (Array.isArray(s.udhaar) ? s.udhaar : []).forEach(function (u) {
      if (!u || !String(u.person || '').trim() || !(parseAmount(u.amount) > 0)) return;
      out.udhaar.push({
        id: String(u.id || Math.random().toString(36).slice(2)), person: String(u.person).trim().slice(0, 60),
        dir: u.dir === 'took' ? 'took' : 'gave', amount: parseAmount(u.amount),
        note: String(u.note || '').slice(0, 200), date: DATE_RE.test(u.date) ? u.date : '', settled: !!u.settled
      });
    });
    return out;
  }

  function exportJSON(s) { return JSON.stringify(Object.assign({ exportedAt: new Date().toISOString() }, s), null, 2); }
  function importJSON(text) {
    try {
      var s = JSON.parse(text);
      if (!s || s.app !== APP_ID) return { ok: false, reason: 'notSpend' };
      return { ok: true, state: sanitize(s) };
    } catch (e) { return { ok: false, reason: 'badFile' }; }
  }

  return {
    APP_ID: APP_ID, OUT_CATS: OUT_CATS, IN_CATS: IN_CATS, newState: newState, ymd: ymd, monthOf: monthOf,
    addMonths: addMonths, parseAmount: parseAmount, fmtMoney: fmtMoney, monthSummary: monthSummary,
    groupByDay: groupByDay, udhaarBalances: udhaarBalances, settlePerson: settlePerson,
    sanitize: sanitize, exportJSON: exportJSON, importJSON: importJSON
  };
});
