/* Qada Salah Tracker - UI. All data stays in localStorage on this device. */
(function () {
  'use strict';

  var L = window.QadaLogic;
  var I18N = window.I18N;
  var PRAYERS = L.PRAYERS;
  var KEY = 'qada-salah-tracker:data:v1';
  var VERSION = '1.0.0';
  var SCREENS = ['today', 'progress', 'history', 'help', 'settings'];

  var state = load();
  var storageOK = true;
  var ui = {
    screen: 'today', weekEnd: null, histLimit: 30, draft: null,
    codeText: '', lastDay: L.ymd(new Date()), installEvent: null
  };

  /* ---------- storage ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var r = L.sanitize(JSON.parse(raw));
        if (r.ok) {
          // keep the undo list if it was saved
          try { var o = JSON.parse(raw); if (Array.isArray(o.undo)) r.state.undo = o.undo.slice(-L.UNDO_LIMIT); } catch (e) {}
          return r.state;
        }
      }
    } catch (e) { /* ignore and start fresh */ }
    return L.newState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOK = true; }
    catch (e) { if (storageOK) toast(t('saveFail')); storageOK = false; }
  }

  /* ---------- i18n ---------- */
  function lang() { return state.settings.lang === 'ur' ? 'ur' : 'en'; }
  function loc() { return lang() === 'ur' ? 'ur-PK' : 'en-GB'; }
  function t(key, params) {
    var s = (I18N[lang()] && I18N[lang()][key]);
    if (s === undefined) s = I18N.en[key];
    if (s === undefined) return key;
    if (params && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, function (m, k) { return params[k] !== undefined ? params[k] : m; });
    return s;
  }
  function pname(p) { return t(p); }
  function fmt(n) { return Number(n).toLocaleString(loc()); }
  function fmt1(n) { return (Math.round(n * 10) / 10).toLocaleString(loc(), { maximumFractionDigits: 1 }); }
  function fmtDate(key, opts) {
    var p = key.split('-').map(Number);
    return new Intl.DateTimeFormat(loc(), opts || { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(p[0], p[1] - 1, p[2]));
  }
  function plural(key, n) {
    var k = n === 1 && lang() === 'en' ? key + '1' : key;
    return t(k, { n: fmt(n) });
  }
  function duration(days) {
    var d = L.splitDuration(days), parts = [];
    if (d.years) parts.push(plural('yearsN', d.years));
    if (d.months) parts.push(plural('monthsN', d.months));
    if (!d.years && d.days) parts.push(plural('daysN', d.days));
    if (!parts.length) parts.push(plural('daysN', days));
    return t('about') + ' ' + parts.slice(0, 2).join(' ');
  }
  function estimateText(e) {
    if (!e) return null;
    if (e.done) return t('finishDone');
    if (e.tooFar) return t('tooFar');
    return fmtDate(e.date, { month: 'long', year: 'numeric' }) + ' \u00b7 ' + duration(e.days);
  }

  /* ---------- tiny DOM helper ---------- */
  function h(tag, props) {
    var el = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else if (typeof c === 'string' || typeof c === 'number') el.appendChild(document.createTextNode(String(c)));
    else el.appendChild(c);
  }
  var ICONS = {
    today: '<path d="M4 20h16M6 20V10a6 6 0 0 1 12 0v10M12 4v2"/>',
    progress: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'
  };
  function icon(name) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICONS[name];
    return s;
  }

  /* ---------- toast, live region, dialogs ---------- */
  var toastTimer = null;
  function announce(msg) { var l = document.getElementById('live'); l.textContent = ''; setTimeout(function () { l.textContent = msg; }, 30); }
  function toast(msg, action) {
    var el = document.getElementById('toast');
    el.textContent = '';
    el.appendChild(h('span', { text: msg }));
    if (action) el.appendChild(h('button', { type: 'button', text: action.label, onclick: function () { hideToast(); action.fn(); } }));
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action ? 6000 : 3000);
  }
  function hideToast() { var el = document.getElementById('toast'); el.hidden = true; clearTimeout(toastTimer); }

  function openDialog(build) {
    var opener = document.activeElement;
    var dlg = document.createElement('dialog');
    dlg.className = 'dlg';
    dlg.setAttribute('aria-modal', 'true');
    var close = function () { if (dlg.open) dlg.close(); };
    dlg.addEventListener('close', function () { dlg.remove(); if (opener && opener.focus && document.contains(opener)) opener.focus({ preventScroll: true }); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.appendChild(build(close));
    document.body.appendChild(dlg);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
    return dlg;
  }
  function confirmDialog(o) {
    openDialog(function (close) {
      var cancel = h('button', { class: 'btn', type: 'button', text: t('cancel'), onclick: close, autofocus: true });
      var ok = h('button', { class: 'btn ' + (o.danger ? 'danger' : 'primary'), type: 'button', text: o.confirmLabel, onclick: function () { close(); o.onConfirm(); } });
      return h('div', { role: 'document' }, h('h2', { text: o.title }), h('p', { text: o.body }), h('div', { class: 'actions' }, cancel, ok));
    });
  }

  /* ---------- app-wide rendering ---------- */
  function applyLangTheme() {
    var html = document.documentElement;
    html.lang = lang();
    html.dir = lang() === 'ur' ? 'rtl' : 'ltr';
    var th = state.settings.theme;
    if (th === 'light' || th === 'dark') html.setAttribute('data-theme', th); else html.removeAttribute('data-theme');
    document.title = t('appName');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      var dark = th === 'dark' || (th === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      meta.setAttribute('content', dark ? '#090d27' : '#eef1f8');
    }
  }

  function route() {
    var hsh = (location.hash || '').replace('#', '');
    var next = SCREENS.indexOf(hsh) >= 0 ? hsh : 'today';
    var changed = next !== ui.screen;
    ui.screen = next;
    render(changed);
  }

  function render(toTop) {
    applyLangTheme();
    var active = document.activeElement;
    var fid = active && active.getAttribute ? active.getAttribute('data-fid') : null;
    var y = window.scrollY;
    var app = document.getElementById('app');
    app.textContent = '';
    ui.lastDay = L.ymd(new Date());
    if (!state.setup) {
      app.appendChild(setupScreen());
    } else {
      var body = { today: todayScreen, progress: progressScreen, history: historyScreen, help: helpScreen, settings: settingsScreen }[ui.screen]();
      app.appendChild(body);
      app.appendChild(navBar());
    }
    if (toTop) window.scrollTo(0, 0); else window.scrollTo(0, y);
    if (fid) {
      var again = app.querySelector('[data-fid="' + fid + '"]');
      if (again && !again.disabled) again.focus({ preventScroll: true });
    }
  }

  function navBar() {
    return h('nav', { class: 'nav', 'aria-label': t('appName') },
      h('ul', null, SCREENS.map(function (s) {
        return h('li', null, h('a', { href: '#' + s, 'aria-current': ui.screen === s ? 'page' : null }, icon(s), h('span', { text: t('nav_' + s) })));
      })));
  }
  function header(title, sub) {
    return h('header', { class: 'head' }, h('h1', { text: title }), sub ? h('div', { class: 'sub', text: sub }) : null);
  }
  function bar(pct, thin) {
    return h('div', { class: 'bar' + (thin ? ' thin' : ''), role: 'presentation' }, h('i', { style: 'width:' + Math.max(0, Math.min(100, pct)) + '%' }));
  }


  /* ---------- sky ring helpers ---------- */
  var NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) { var e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function polar(r, deg) { var a = (deg - 90) * Math.PI / 180; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)]; }
  function arcD(r, a0, a1) {
    var s = polar(r, a0), e = polar(r, a1);
    return 'M' + s[0].toFixed(2) + ' ' + s[1].toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + ((a1 - a0) > 180 ? 1 : 0) + ' 1 ' + e[0].toFixed(2) + ' ' + e[1].toFixed(2);
  }
  function goalRing(pct, color) {
    var svg = svgEl('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' });
    var C = 2 * Math.PI * 88;
    svg.appendChild(svgEl('circle', { cx: 100, cy: 100, r: 88, class: 'ring-track' }));
    svg.appendChild(svgEl('circle', { cx: 100, cy: 100, r: 88, class: 'ring-fill', transform: 'rotate(-90 100 100)',
      style: 'stroke:' + color, 'stroke-dasharray': C.toFixed(2), 'stroke-dashoffset': (C * (1 - Math.max(0, Math.min(100, pct)) / 100)).toFixed(2) }));
    return svg;
  }
  // One arc per prayer, filled in that prayer's sky colour.
  function sixRing(per) {
    var svg = svgEl('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' });
    PRAYERS.forEach(function (p, i) {
      var a0 = i * 60 + 5, a1 = (i + 1) * 60 - 5;
      svg.appendChild(svgEl('path', { d: arcD(90, a0, a1), class: 'ring-track' }));
      var pct = per[p].pct;
      if (pct > 0) {
        var end = a0 + (a1 - a0) * Math.max(pct, 2.5) / 100;
        svg.appendChild(svgEl('path', { d: arcD(90, a0, Math.min(end, a1)), class: 'ring-fill', style: 'stroke:var(--s-' + p + ')' }));
      }
    });
    return svg;
  }
  function checkIcon() {
    var s = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    s.appendChild(svgEl('path', { d: 'M5 12.5l4.5 4.5L19 7.5' }));
    return s;
  }
  function legend() {
    return h('div', { class: 'legend', 'aria-hidden': 'true' }, PRAYERS.map(function (p) { return h('span', { class: 'p-' + p }, h('i'), pname(p)); }));
  }

  /* ======================= SETUP ======================= */
  function setupScreen() {
    if (!ui.draft) {
      ui.draft = { baligh: '15', age: '', some: false, yearsPrayed: '0', unsure: false, totals: {}, done: {} };
      PRAYERS.forEach(function (p) { ui.draft.totals[p] = 0; ui.draft.done[p] = 0; });
    }
    var d = ui.draft;
    var estLine = h('p', { class: 'num' });
    var errBox = h('p', { class: 'err', hidden: true, role: 'alert' });
    var startBtn = h('button', { class: 'btn primary block', type: 'button', text: t('setupStart') });
    var inputs = {};

    function calc() {
      return L.calcSetup({ baligh: d.baligh, age: d.age, yearsPrayed: d.some ? d.yearsPrayed : 0, unsure: d.unsure });
    }
    function validInputs() {
      var b = Number(d.baligh), a = Number(d.age);
      return d.age !== '' && d.baligh !== '' && isFinite(a) && isFinite(b) && a >= 5 && a <= 120 && b >= 5 && b <= 40;
    }
    function recompute(overwrite) {
      var c = calc();
      if (validInputs()) {
        if (overwrite) PRAYERS.forEach(function (p) { d.totals[p] = c.totals[p]; if (inputs[p]) inputs[p].total.value = c.totals[p]; });
        estLine.textContent = c.days > 0 ? t('estimateLine', { y: fmt(c.missedYears), d: fmt(c.days) }) : t('setupNone');
        errBox.hidden = true;
      } else {
        estLine.textContent = '';
      }
      startBtn.disabled = !validInputs();
    }
    function numField(id, label, hint, key, opts) {
      var inp = h('input', { type: 'number', id: id, inputmode: opts.decimal ? 'decimal' : 'numeric', min: 0, step: opts.decimal ? 'any' : 1, value: d[key],
        oninput: function () { d[key] = inp.value; recompute(true); } });
      return h('label', { class: 'field', for: id }, label, hint ? h('span', { class: 'hint', text: hint }) : null, inp);
    }

    var someWrap = h('div', { hidden: !d.some }, numField('f-years', t('yearsPrayed'), t('yearsPrayedHint'), 'yearsPrayed', { decimal: true }));
    var someChk = h('input', { type: 'checkbox', id: 'f-some', checked: d.some, onchange: function () { d.some = someChk.checked; someWrap.hidden = !d.some; recompute(true); } });
    var unsureChk = h('input', { type: 'checkbox', id: 'f-unsure', checked: d.unsure, onchange: function () { d.unsure = unsureChk.checked; recompute(true); } });

    var editor = numbersEditor(d.totals, d.done, 0, inputs, function (p, kind, v) { d[kind === 'total' ? 'totals' : 'done'][p] = v; });

    startBtn.addEventListener('click', function () {
      if (!validInputs()) { errBox.textContent = t('setupBadAge'); errBox.hidden = false; return; }
      var c = calc();
      PRAYERS.forEach(function (p) {
        state.totals[p] = Math.max(0, Math.round(Number(d.totals[p]) || 0));
        state.base[p] = Math.max(0, Math.round(Number(d.done[p]) || 0));
      });
      state.setup = { baligh: Number(d.baligh), age: Number(d.age), yearsPrayed: c.yearsPrayed, missedYears: c.missedYears, unsure: d.unsure, createdAt: L.ymd(new Date()) };
      ui.draft = null;
      save();
      location.hash = '#today';
      render(true);
    });

    var langRow = langSwitch();
    var screen = h('div', { class: 'screen setup' },
      h('section', { class: 'hero' }, h('div', { class: 'row between' }, h('h1', { text: t('setupTitle') }), langRow), h('p', { text: t('setupIntro') })),
      h('section', { class: 'card stack' },
        numField('f-baligh', t('baligh'), t('balighHint'), 'baligh', {}),
        numField('f-age', t('age'), null, 'age', {}),
        h('div', null,
          h('label', { class: 'check', for: 'f-some' }, someChk, h('span', { text: t('prayedSome') })),
          someWrap),
        h('label', { class: 'check', for: 'f-unsure' }, unsureChk, h('span', { text: t('unsure') }))),
      h('section', { class: 'card' },
        h('h2', { text: t('estimateTitle') }),
        estLine,
        editor,
        h('p', { class: 'hint', text: t('estimateNote') }),
        h('p', { class: 'hint', text: t('setupLater') })),
      errBox, startBtn,
      h('p', { class: 'hint muted', text: t('privacy') }));
    recompute(false);
    return screen;
  }

  // Shared editor: total owed + completed per prayer. minDone = logged count per prayer (object) or 0.
  function numbersEditor(totals, done, minDone, store, onChange) {
    var tbl = h('div', { class: 'numtable', role: 'group', 'aria-label': t('editTitle') });
    tbl.appendChild(h('span', { class: 'th' }));
    tbl.appendChild(h('span', { class: 'th', text: t('edTotal') }));
    tbl.appendChild(h('span', { class: 'th', text: t('edDone') }));
    PRAYERS.forEach(function (p) {
      var ti = h('input', { type: 'number', inputmode: 'numeric', min: 0, step: 1, value: totals[p], 'aria-label': pname(p) + ' ' + t('edTotal'),
        oninput: function () { onChange(p, 'total', ti.value === '' ? 0 : Number(ti.value)); } });
      var di = h('input', { type: 'number', inputmode: 'numeric', min: (minDone && minDone[p]) || 0, step: 1, value: done[p], 'aria-label': pname(p) + ' ' + t('edDone'),
        oninput: function () { onChange(p, 'done', di.value === '' ? 0 : Number(di.value)); } });
      store[p] = { total: ti, done: di };
      tbl.appendChild(h('strong', { class: 'p-' + p, text: pname(p) }));
      tbl.appendChild(ti);
      tbl.appendChild(di);
    });
    return tbl;
  }

  /* ======================= TODAY ======================= */
  function todayScreen() {
    var now = new Date(), today = L.ymd(now);
    var sum = L.summary(state);
    var gs = L.goalStatus(state, today, now.getHours());
    var dateStr = new Intl.DateTimeFormat(loc(), { weekday: 'long', day: 'numeric', month: 'long' }).format(now);

    // hero: today's goal ring
    var hasGoal = gs.goal > 0 && gs.state !== 'complete';
    var pct = hasGoal ? Math.min(100, gs.done / gs.goal * 100) : (gs.state === 'complete' ? 100 : 0);
    var msg = gs.state === 'complete' ? t('allDone') : gs.state === 'off' ? t('goalOff') : gs.state === 'met' ? t('goalMet') : gs.state === 'behind' ? t('goalBehind', { n: fmt(gs.left) }) : t('goalOnTrack');
    var hero = h('section', { class: 'hero', 'aria-labelledby': 'h-goal' },
      h('h2', { id: 'h-goal', text: t('goalTitle') }),
      h('div', { class: 'ringbox', role: 'img', 'aria-label': hasGoal ? t('goalLine', { n: fmt(gs.done), goal: fmt(gs.goal) }) : t('qadaToday', {}) + ': ' + fmt(gs.done) },
        goalRing(pct, gs.state === 'met' || gs.state === 'complete' ? '#46d1ab' : 'var(--hero-gold)'),
        h('div', { class: 'ringcenter' }, h('div', { class: 'ringnum num', text: fmt(gs.done) }),
          h('div', { class: 'ringsub', text: hasGoal ? t('ofGoal', { goal: fmt(gs.goal) }) : t('qadaToday') }))),
      h('p', { class: 'note', text: msg }),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost small', type: 'button', text: t('goalChange'), onclick: goalDialog })));

    // current prayers as six sky stones
    var ticks = L.currentTicks(state, today);
    var tickCount = ticks.filter(Boolean).length;
    var grid = h('div', { class: 'sky' });
    PRAYERS.forEach(function (p, i) {
      var cb = h('input', { type: 'checkbox', checked: ticks[i], 'data-fid': 'tick-' + p,
        onchange: function () { L.toggleCurrent(state, L.ymd(new Date()), p); save(); render(); } });
      var sub = p === 'witr' ? t('witrNote') : t('rakah', { n: L.RAKAHS[p] });
      grid.appendChild(h('label', { class: 'stone p-' + p + (ticks[i] ? ' on' : '') }, cb,
        h('span', { class: 'orb' }, checkIcon()), h('span', { class: 'tname', text: pname(p) }), h('span', { class: 'tsub', text: sub })));
    });
    var curCard = h('section', { class: 'card', 'aria-labelledby': 'h-cur' },
      h('div', { class: 'row between' }, h('h2', { id: 'h-cur', text: t('currentTitle') }), h('span', { class: 'muted num', text: t('currentCount', { n: fmt(tickCount) }) })),
      h('p', { class: 'hint', text: t('currentHint') }), grid);

    // qada tiles
    var last = state.undo[state.undo.length - 1];
    var undoBtn = h('button', { class: 'btn small', type: 'button', disabled: !last, 'data-fid': 'undo', onclick: doUndo,
      text: last ? t('undoLast') + ' (\u2066' + (last.n > 0 ? '+1' : '\u22121') + '\u2069 ' + pname(last.p) + ')' : t('undoLast') });
    var list = h('div', { class: 'qlist' });
    PRAYERS.forEach(function (p) {
      var per = sum.per[p];
      var todayCount = (state.days[today] || [0, 0, 0, 0, 0, 0])[PRAYERS.indexOf(p)];
      var finished = per.remaining === 0 && per.total > 0;
      var plus = h('button', { class: 'btn-plus', type: 'button', 'data-fid': 'plus-' + p, disabled: per.remaining === 0,
        'aria-label': per.remaining === 0 ? pname(p) + ': ' + t('prayerDone') : t('plusLabel', { p: pname(p), n: fmt(per.remaining) }),
        text: per.remaining === 0 ? (per.total > 0 ? '\u2713' : '\u2013') : t('plus1'), onclick: function () { doLog(p, 1); } });
      var minus = h('button', { class: 'btn-minus', type: 'button', 'data-fid': 'minus-' + p, disabled: todayCount <= 0,
        'aria-label': t('minusLabel', { p: pname(p) }), text: t('minus1'), onclick: function () { doLog(p, -1); } });
      list.appendChild(h('div', { class: 'qtile p-' + p },
        h('div', { class: 'qinfo' },
          h('div', { class: 'qname', text: pname(p) }),
          h('div', { class: 'qleft num', text: finished ? t('prayerDone') : t('left', { n: fmt(per.remaining) }) }),
          todayCount > 0 ? h('div', { class: 'qtoday num', text: t('todayN', { n: fmt(todayCount) }) }) : null,
          bar(per.pct, true)),
        h('div', { class: 'qact' }, minus, plus)));
    });
    var qCard = h('section', { class: 'card', 'aria-labelledby': 'h-qada' },
      h('div', { class: 'row between' }, h('h2', { id: 'h-qada', text: t('qadaTitle') }), undoBtn), list);

    return h('div', { class: 'screen' }, header(t('today_title'), dateStr), hero, curCard, qCard);
  }

  function doLog(p, delta) {
    var today = L.ymd(new Date());
    var r = L.logQada(state, today, p, delta);
    if (!r.ok) return;
    save();
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
    var rem = L.summary(state).per[p].remaining;
    var msg = rem === 0 && delta > 0 ? t('prayerComplete', { p: pname(p) }) : t(delta > 0 ? 'added' : 'removed', { p: pname(p), n: fmt(rem) });
    render();
    announce(msg);
    toast(msg, { label: t('undo'), fn: doUndo });
  }
  function doUndo() {
    var e = L.undo(state);
    if (!e) return;
    save();
    render();
    var msg = t('undone') + ': ' + (e.n > 0 ? '+1' : '\u22121') + ' ' + pname(e.p);
    announce(msg);
    toast(msg);
  }

  function goalDialog() {
    openDialog(function (close) {
      var inp = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: 1000, step: 1, value: state.goal, id: 'g-in', 'aria-label': t('goalLabel') });
      var set = function (n) { inp.value = Math.max(0, Math.min(1000, n)); };
      var cur = function () { return Math.max(0, Math.round(Number(inp.value) || 0)); };
      var quick = h('div', { class: 'quick', role: 'group', 'aria-label': t('goalQuick') }, [1, 2, 3, 6, 12].map(function (n) {
        return h('button', { class: 'btn small', type: 'button', text: fmt(n), onclick: function () { set(n); } });
      }));
      return h('div', null,
        h('h2', { text: t('dailyGoal') }),
        h('label', { for: 'g-in', class: 'muted', text: t('goalLabel') }),
        h('div', { class: 'stepper' },
          h('button', { class: 'btn', type: 'button', 'aria-label': t('minus1'), text: '\u2212', onclick: function () { set(cur() - 1); } }),
          inp,
          h('button', { class: 'btn', type: 'button', 'aria-label': t('plus1'), text: '+', onclick: function () { set(cur() + 1); } })),
        quick,
        h('p', { class: 'hint', style: 'margin-top:10px', text: t('worthNote') }),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', text: t('cancel'), onclick: close }),
          h('button', { class: 'btn primary', type: 'button', text: t('save'), onclick: function () { state.goal = cur(); save(); close(); render(); } })));
    });
  }

  /* ======================= PROGRESS ======================= */
  function progressScreen() {
    var today = L.ymd(new Date());
    var sum = L.summary(state);
    var st = L.streak(state, today);
    var pace = L.avgPace(state, today);
    var est = sum.complete ? { done: true } : L.finishEstimate(sum.remaining, pace, today);
    var pctTxt = L.fmtPct(sum.pct, sum.complete);
    var remTxt = fmt(sum.remaining);

    var main = h('section', { class: 'hero', 'aria-labelledby': 'h-rem' },
      h('h2', { id: 'h-rem', text: t('remaining') }),
      h('div', { class: 'ringbox', role: 'img', 'aria-label': t('remaining') + ': ' + remTxt + ', ' + t('percentDone', { n: pctTxt }) },
        sixRing(sum.per),
        h('div', { class: 'ringcenter' }, h('div', { class: 'ringnum num', style: remTxt.length > 6 ? 'font-size:2.3rem' : (remTxt.length > 4 ? 'font-size:2.7rem' : null), text: remTxt }),
          h('div', { class: 'ringsub num', text: t('percentDone', { n: pctTxt }) }))),
      legend(),
      h('p', { class: 'note num', style: 'margin-top:12px', text: t('completed') + ': ' + fmt(sum.done) + ' ' + t('ofTotal', { n: fmt(sum.total) }) }));

    var stats = h('div', { class: 'grid2' },
      h('section', { class: 'card' }, h('div', { class: 'muted', text: t('streak') }),
        h('div', { class: 'stat num', text: plural('streakDays', st.current) }),
        h('div', { class: 'hint num', text: t('streakBest', { n: fmt(st.best) }) })),
      h('section', { class: 'card' }, h('div', { class: 'muted', text: t('pace') }),
        pace > 0 ? h('div', { class: 'stat num', text: t('perDay', { n: fmt1(pace) }) }) : h('div', { class: 'hint', text: t('paceNone') })));

    var fin = h('section', { class: 'card' }, h('div', { class: 'muted', text: t('finish') }),
      h('div', { class: 'stat', text: estimateText(est) || t('finishNone') }));

    var per = h('section', { class: 'card', 'aria-labelledby': 'h-per' }, h('h2', { id: 'h-per', text: t('perPrayer') }));
    var plist = h('div', { class: 'plist' });
    PRAYERS.forEach(function (p) {
      var r = sum.per[p];
      plist.appendChild(h('div', { class: 'prow p-' + p },
        h('div', { class: 'row between' }, h('strong', { text: pname(p) }), h('span', { class: 'num muted', text: t('ofN', { r: fmt(r.remaining), t: fmt(r.total) }) })),
        bar(r.pct, true)));
    });
    per.appendChild(plist);

    var gf = h('section', { class: 'card', 'aria-labelledby': 'h-gf' }, h('h2', { id: 'h-gf', text: t('goalFinishTitle') }));
    var goalEst = state.goal > 0 ? (sum.complete ? { done: true } : L.finishEstimate(sum.remaining, state.goal, today)) : null;
    gf.appendChild(h('div', { class: 'scen' }, h('div', { class: 'muted', text: t('atGoal', { n: fmt(state.goal) }) }),
      h('strong', { text: estimateText(goalEst) || t('goalFinishNone') })));
    L.scenarios(state, today).forEach(function (sc) {
      gf.appendChild(h('div', { class: 'scen' }, h('div', { class: 'muted', text: t('atWorth', { k: fmt(sc.k), n: fmt(sc.perDay) }) }),
        h('strong', { text: estimateText(sc.est) || '\u2013' })));
    });
    gf.appendChild(h('p', { class: 'hint', text: t('worthNote') }));
    gf.appendChild(h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap' },
      h('button', { class: 'btn small', type: 'button', text: t('goalChange'), onclick: goalDialog }),
      h('button', { class: 'btn small', type: 'button', text: t('editNumbers'), onclick: editNumbersDialog })));

    return h('div', { class: 'screen' }, header(t('progress_title')), main, stats, fin, per, gf);
  }

  function editNumbersDialog() {
    openDialog(function (close) {
      var totals = {}, done = {}, logged = {}, store = {}, vals = { total: {}, done: {} };
      PRAYERS.forEach(function (p) {
        totals[p] = state.totals[p]; logged[p] = L.loggedCount(state, p); done[p] = L.doneCount(state, p);
        vals.total[p] = totals[p]; vals.done[p] = done[p];
      });
      var err = h('p', { class: 'err', hidden: true, role: 'alert', text: t('editBad') });
      var totalLogged = PRAYERS.reduce(function (a, p) { return a + logged[p]; }, 0);
      var editor = numbersEditor(totals, done, logged, store, function (p, kind, v) { vals[kind][p] = v; });
      return h('div', null,
        h('h2', { text: t('editTitle') }), editor,
        h('p', { class: 'hint', style: 'margin-top:10px', text: t('editNote', { n: fmt(totalLogged) }) }), err,
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', text: t('cancel'), onclick: close }),
          h('button', { class: 'btn primary', type: 'button', text: t('save'), onclick: function () {
            var ok = PRAYERS.every(function (p) {
              var tt = vals.total[p], dd = vals.done[p];
              return isFinite(tt) && isFinite(dd) && tt >= 0 && dd >= logged[p];
            });
            if (!ok) { err.hidden = false; return; }
            PRAYERS.forEach(function (p) { state.totals[p] = Math.round(vals.total[p]); state.base[p] = Math.round(vals.done[p]) - logged[p]; });
            save(); close(); render();
          } })));
    });
  }

  /* ======================= HISTORY ======================= */
  function historyScreen() {
    var today = L.ymd(new Date());
    if (!ui.weekEnd || ui.weekEnd > today) ui.weekEnd = today;
    var wk = L.week(state, ui.weekEnd);
    var max = Math.max(1, state.goal || 0);
    wk.forEach(function (d) { if (d.total > max) max = d.total; });
    var weekTotal = wk.reduce(function (a, d) { return a + d.total; }, 0);
    var range = fmtDate(wk[0].date, { day: 'numeric', month: 'short' }) + ' \u2013 ' + fmtDate(wk[6].date, { day: 'numeric', month: 'short' });

    var chart = h('div', { class: 'chart', role: 'img', 'aria-label': t('chartLabel', { range: range }) + ': ' + wk.map(function (d) { return fmtDate(d.date, { weekday: 'long' }) + ' ' + d.total; }).join(', ') });
    if (state.goal > 0) {
      var gl = h('div', { class: 'goalline', style: 'bottom:' + (28 + state.goal / max * 130) + 'px' }, h('span', { text: t('goalLineLabel') + ' ' + fmt(state.goal) }));
      chart.appendChild(gl);
    }
    wk.forEach(function (d) {
      var segs = PRAYERS.map(function (p, i) { return d.per[i] > 0 ? h('i', { class: 'p-' + p, style: 'height:' + (d.per[i] / d.total * 100) + '%' }) : null; });
      chart.appendChild(h('div', { class: 'col', 'aria-hidden': 'true' },
        h('div', { class: 'val num', text: d.total ? fmt(d.total) : '' }),
        h('div', { class: 'stack-v', style: 'height:' + (d.total ? Math.max(8, d.total / max * 130) : 4) + 'px' }, segs),
        h('div', { class: 'lbl', text: fmtDate(d.date, { weekday: 'short' }) })));
    });

    var canNext = ui.weekEnd < today;
    var weekCard = h('section', { class: 'card', 'aria-labelledby': 'h-week' },
      h('h2', { id: 'h-week', text: ui.weekEnd === today ? t('thisWeek') : range }),
      h('div', { class: 'muted', text: range }), chart,
      h('div', { class: 'row between', style: 'margin-top:8px' },
        h('span', { class: 'num', text: t('weekTotal', { n: fmt(weekTotal) }) }),
        h('span', { class: 'num muted', text: t('weekAvg', { n: fmt1(weekTotal / 7) }) })),
      h('div', { class: 'row', style: 'gap:10px;margin-top:12px' },
        h('button', { class: 'btn small', type: 'button', text: t('prevWeek'), onclick: function () { ui.weekEnd = L.addDays(ui.weekEnd, -7); render(); } }),
        h('button', { class: 'btn small', type: 'button', disabled: !canNext, text: t('nextWeek'), onclick: function () { var n = L.addDays(ui.weekEnd, 7); ui.weekEnd = n > today ? today : n; render(); } })));

    // log
    var keys = {};
    Object.keys(state.days).forEach(function (k) { keys[k] = 1; });
    Object.keys(state.current).forEach(function (k) { keys[k] = 1; });
    var dates = Object.keys(keys).sort().reverse();
    var logCard = h('section', { class: 'card', 'aria-labelledby': 'h-log' }, h('h2', { id: 'h-log', text: t('log') }));
    if (!dates.length) logCard.appendChild(h('p', { class: 'muted', text: t('noLog') }));
    dates.slice(0, ui.histLimit).forEach(function (k) {
      var arr = state.days[k] || [0, 0, 0, 0, 0, 0];
      var total = arr.reduce(function (a, b) { return a + b; }, 0);
      var cur = L.currentTicks(state, k).filter(Boolean).length;
      var chips = h('div', null);
      PRAYERS.forEach(function (p, i) { if (arr[i] > 0) chips.appendChild(h('span', { class: 'chip num p-' + p, text: pname(p) + ' ' + fmt(arr[i]) })); });
      logCard.appendChild(h('div', { class: 'logrow' },
        h('div', { class: 'row between' }, h('strong', { text: fmtDate(k, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) }),
          h('span', { class: 'num', text: t('qadaTotal', { n: fmt(total) }) })),
        total > 0 ? chips : null,
        cur > 0 ? h('div', { class: 'hint num', text: t('currentShort', { n: fmt(cur) }) }) : null));
    });
    if (dates.length > ui.histLimit) {
      logCard.appendChild(h('button', { class: 'btn block', type: 'button', text: t('showMore'), onclick: function () { ui.histLimit += 30; render(); } }));
    }
    return h('div', { class: 'screen' }, header(t('history_title')), weekCard, logCard);
  }

  /* ======================= HELP ======================= */
  function helpScreen() {
    var items = (I18N[lang()] && I18N[lang()].help) || I18N.en.help;
    var scr = h('div', { class: 'screen help' }, header(t('help_title')));
    items.forEach(function (it) {
      scr.appendChild(h('section', { class: 'card' }, h('h2', { text: it.h }), it.p.map(function (x) { return h('p', { text: x }); })));
    });
    return scr;
  }

  /* ======================= SETTINGS ======================= */
  function langSwitch() {
    return h('div', { class: 'seg', role: 'group', 'aria-label': t('language'), style: 'min-width:150px' },
      ['en', 'ur'].map(function (l) {
        return h('button', { type: 'button', 'aria-pressed': lang() === l ? 'true' : 'false', lang: l, text: I18N[l].langName,
          onclick: function () { state.settings.lang = l; save(); render(); } });
      }));
  }
  function themeSwitch() {
    var opts = [['system', 'themeSystem'], ['light', 'themeLight'], ['dark', 'themeDark']];
    return h('div', { class: 'seg', role: 'group', 'aria-label': t('theme') }, opts.map(function (o) {
      return h('button', { type: 'button', 'aria-pressed': state.settings.theme === o[0] ? 'true' : 'false', text: t(o[1]),
        onclick: function () { state.settings.theme = o[0]; save(); render(); } });
    }));
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function copyText(text, ta) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(ta); });
    }
    return Promise.resolve(legacyCopy(ta));
  }
  function legacyCopy(ta) {
    try { ta.focus(); ta.select(); return document.execCommand('copy'); } catch (e) { return false; }
  }

  function askRestore(result) {
    if (!result.ok) { toast(t('importBadFile')); return; }
    var s = L.summary(result.state);
    confirmDialog({
      title: t('importTitle'), body: t('importBody', { done: fmt(s.done), rem: fmt(s.remaining) }), confirmLabel: t('importConfirm'),
      onConfirm: function () {
        state = result.state;
        if (!state.setup) state.setup = { baligh: 15, age: 0, yearsPrayed: 0, missedYears: 0, unsure: false, createdAt: L.ymd(new Date()) };
        save(); ui.codeText = ''; render(); toast(t('importDone'));
      }
    });
  }

  function settingsScreen() {
    var scr = h('div', { class: 'screen' }, header(t('settings_title')));

    scr.appendChild(h('section', { class: 'card' }, h('h2', { text: t('language') }), langSwitch()));
    scr.appendChild(h('section', { class: 'card' }, h('h2', { text: t('theme') }), themeSwitch()));

    scr.appendChild(h('section', { class: 'card stack' },
      h('h2', { text: t('dailyGoal') }),
      h('div', { class: 'row between' }, h('span', { class: 'num', text: state.goal > 0 ? t('goalValue', { n: fmt(state.goal) }) : t('goalValueOff') }),
        h('button', { class: 'btn small', type: 'button', text: t('goalChange'), onclick: goalDialog })),
      h('button', { class: 'btn block', type: 'button', text: t('numbers'), onclick: editNumbersDialog })));

    // backup
    var codeBox = h('textarea', { readonly: true, rows: 5, 'aria-label': t('codeShown'), onfocus: function (e) { e.target.select(); } });
    codeBox.value = ui.codeText;
    codeBox.hidden = !ui.codeText;
    var pasteBox = h('textarea', { 'aria-label': t('importCodeLabel'), placeholder: 'QADA1:...', rows: 3 });
    var fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true',
      onchange: function () {
        var f = fileInput.files && fileInput.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = function () { askRestore(L.importJSON(String(rd.result))); fileInput.value = ''; };
        rd.onerror = function () { toast(t('importBadFile')); };
        rd.readAsText(f);
      } });
    scr.appendChild(h('section', { class: 'card stack' },
      h('h2', { text: t('backup' ) }),
      h('p', { class: 'hint', text: t('backupNote') }),
      h('button', { class: 'btn block', type: 'button', text: t('exportFile'), onclick: function () {
        download('qada-backup-' + L.ymd(new Date()) + '.json', L.exportJSON(state)); toast(t('exportDone'));
      } }),
      h('button', { class: 'btn block', type: 'button', text: t('copyCode'), onclick: function () {
        ui.codeText = L.toBackupCode(state);
        codeBox.value = ui.codeText; codeBox.hidden = false;
        copyText(ui.codeText, codeBox).then(function (ok) { if (ok) toast(t('codeCopied')); });
      } }),
      codeBox,
      h('button', { class: 'btn block', type: 'button', text: t('importFile'), onclick: function () { fileInput.click(); } }),
      fileInput,
      h('label', { class: 'field' }, t('importCodeLabel'), pasteBox),
      h('button', { class: 'btn block', type: 'button', text: t('importCode'), onclick: function () {
        if (!pasteBox.value.trim()) return;
        askRestore(L.fromBackupCode(pasteBox.value));
      } })));

    // install
    var inst = h('section', { class: 'card stack' }, h('h2', { text: t('install') }), h('p', { text: t('installBody') }));
    if (ui.installEvent) {
      inst.appendChild(h('button', { class: 'btn primary block', type: 'button', text: t('installBtn'), onclick: function () {
        var ev = ui.installEvent; ui.installEvent = null; ev.prompt(); render();
      } }));
    }
    scr.appendChild(inst);

    // reset
    scr.appendChild(h('section', { class: 'card stack' },
      h('h2', { text: t('reset') }), h('p', { class: 'hint', text: t('resetBody') }),
      h('button', { class: 'btn danger block', type: 'button', text: t('reset'), onclick: function () {
        confirmDialog({ title: t('resetTitle'), body: t('resetBody'), confirmLabel: t('resetConfirm'), danger: true, onConfirm: function () {
          var keepLang = state.settings;
          state = L.newState(); state.settings = keepLang; ui.codeText = ''; ui.draft = null;
          save(); location.hash = '#today'; render(true); toast(t('resetDone'));
        } });
      } })));

    scr.appendChild(h('p', { class: 'hint muted', text: t('privacy') + ' \u00b7 ' + t('version', { v: VERSION }) }));
    return scr;
  }

  /* ---------- boot ---------- */
  window.addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) render(); });
  setInterval(function () { if (!document.hidden && L.ymd(new Date()) !== ui.lastDay) { ui.weekEnd = null; render(); } }, 60000);
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ui.installEvent = e; if (ui.screen === 'settings') render(); });
  window.addEventListener('appinstalled', function () { ui.installEvent = null; });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  route();
})();
