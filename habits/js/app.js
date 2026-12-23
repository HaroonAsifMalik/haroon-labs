/* Habits - UI. All data stays in localStorage on this device. */
(function () {
  'use strict';
  var L = window.HabitsLogic;
  var KEY = 'habits-v1';
  var $app = document.getElementById('app');
  var state = load();
  var today = L.ymd(new Date());
  var ui = { day: today, month: today.slice(0, 7) };
  var WD = [[1, 'M'], [2, 'T'], [3, 'W'], [4, 'T'], [5, 'F'], [6, 'S'], [0, 'S']];
  var WD_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function load() {
    try { var raw = localStorage.getItem(KEY); if (raw) return L.sanitize(JSON.parse(raw)); } catch (e) {}
    return L.newState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('Could not save. Browser storage may be full or blocked.'); }
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function find(id) { return state.habits.filter(function (h) { return h.id === id; })[0]; }
  function dayLabel(d) {
    if (d === today) return 'Today';
    if (d === L.addDays(today, -1)) return 'Yesterday';
    return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
  }
  function scheduleText(h) {
    if (h.days.length === 7) return 'Every day';
    if (h.days.join() === '1,2,3,4,5') return 'Weekdays';
    return WD.filter(function (w) { return h.days.indexOf(w[0]) >= 0; }).map(function (w) { return WD_LONG[w[0]].slice(0, 3); }).join(', ');
  }
  var toastT;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2600);
  }
  var CHECK = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // ---------- today ----------
  function renderToday() {
    today = L.ymd(new Date());
    if (ui.day > today) ui.day = today;
    document.title = 'Habits';
    // Going back to days before a habit existed still lists it, so past days can be filled in.
    var wd = L.weekday(ui.day);
    var due = state.habits.filter(function (h) { return h.days.indexOf(wd) >= 0; });
    var rest = state.habits.filter(function (h) { return h.days.indexOf(wd) < 0; });
    var p = { due: due.length, done: due.filter(function (h) { return L.isDone(h, ui.day); }).length }, pct = p.due ? p.done / p.due : 0;
    var html = '<header class="top"><h1>Habits</h1><button type="button" class="btn primary" id="new">+ New habit</button></header>';
    if (!state.habits.length) {
      html += '<div class="empty"><b>Start with one small habit</b><span>Pray Fajr on time, walk 20 minutes, read 10 pages, drink 8 glasses of water...</span>' +
        '<button type="button" class="btn primary" id="new2">Add your first habit</button></div>';
    } else {
      html += '<section class="hero"><div class="ring" style="--p:' + (pct * 360) + 'deg"><b>' + p.done + '<small>/' + p.due + '</small></b></div>' +
        '<div class="dnav"><button type="button" class="btn ghost" data-day="-1" aria-label="Previous day">&lsaquo;</button>' +
        '<div><h2>' + dayLabel(ui.day) + '</h2><span>' + (p.due && p.done === p.due ? 'All done. Nice work!' : p.due ? (p.due - p.done) + ' to go' : 'Nothing due') + '</span></div>' +
        '<button type="button" class="btn ghost" data-day="1" aria-label="Next day"' + (ui.day >= today ? ' disabled' : '') + '>&rsaquo;</button></div></section>';
      html += '<ul class="list">' + due.map(row).join('') + '</ul>';
      if (rest.length) html += '<h3 class="sub">Not scheduled ' + (ui.day === today ? 'today' : 'this day') + '</h3><ul class="list rest">' + rest.map(row).join('') + '</ul>';
    }
    html += '<details class="card backup"><summary>Backup</summary><p class="muted">Your habits live only in this browser. Download a backup now and then and keep it somewhere safe.</p>' +
      '<div class="row"><button type="button" class="btn" id="export">Download backup</button><label class="btn">Restore from file<input type="file" id="import" accept=".json,application/json" hidden></label></div></details>';
    $app.innerHTML = html;

    $app.querySelectorAll('#new,#new2').forEach(function (b) { b.onclick = function () { editHabit(null); }; });
    $app.querySelectorAll('[data-day]').forEach(function (b) { b.onclick = function () { ui.day = L.addDays(ui.day, Number(b.dataset.day)); renderToday(); }; });
    $app.querySelectorAll('[data-tick]').forEach(function (b) {
      b.onclick = function () {
        var h = find(b.dataset.tick), on = L.toggle(h, ui.day); save(); renderToday();
        if (on && ui.day === today) { var s = L.streak(h, today); if (s > 1) toast(h.name + ': ' + s + '-day streak!'); }
      };
    });
    bindBackup();
  }

  function row(h) {
    var done = L.isDone(h, ui.day), s = L.streak(h, today), dots = '';
    for (var i = 6; i >= 0; i--) {
      var d = L.addDays(ui.day, -i);
      dots += '<i class="' + (L.isDone(h, d) ? 'on' : L.isDue(h, d) ? '' : 'off') + '" title="' + d + '"></i>';
    }
    return '<li style="--c:' + h.color + '"><button type="button" class="tick" data-tick="' + h.id + '" aria-pressed="' + done + '" aria-label="' + esc(h.name) + (done ? ', done' : ', not done') + '">' + CHECK + '</button>' +
      '<a href="#/h/' + h.id + '" class="hl"><b>' + esc(h.name) + '</b><span>' + (s ? s + '-day streak' : scheduleText(h)) + '</span></a>' +
      '<span class="dots" aria-hidden="true">' + dots + '</span></li>';
  }

  // ---------- one habit ----------
  function renderHabit(id) {
    var h = find(id);
    if (!h) { location.hash = '#/'; return; }
    today = L.ymd(new Date());
    document.title = h.name + ' - Habits';
    var cells = L.monthGrid(ui.month);
    var html = '<header class="top"><a href="#/" class="btn ghost back" aria-label="Back">&larr;</a><h1 class="hn" style="--c:' + h.color + '">' + esc(h.name) + '</h1>' +
      '<button type="button" class="btn" id="edit">Edit</button></header><p class="muted sched">' + scheduleText(h) + '</p>' +
      '<div class="stats"><div><span>Streak</span><b>' + L.streak(h, today) + '</b></div><div><span>Best</span><b>' + L.bestStreak(h, today) + '</b></div>' +
      '<div><span>Last 30 days</span><b>' + L.rate(h, today, 30) + '%</b></div></div>' +
      '<section class="card"><div class="mnav"><button type="button" class="btn ghost" data-m="-1" aria-label="Previous month">&lsaquo;</button><h2>' +
      new Date(ui.month + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + '</h2>' +
      '<button type="button" class="btn ghost" data-m="1" aria-label="Next month"' + (ui.month >= today.slice(0, 7) ? ' disabled' : '') + '>&rsaquo;</button></div>' +
      '<div class="cal" style="--c:' + h.color + '">' + WD.map(function (w) { return '<span class="wd">' + w[1] + '</span>'; }).join('') +
      cells.map(function (d) {
        if (!d) return '<span></span>';
        var future = d > today, cls = L.isDone(h, d) ? 'on' : L.isDue(h, d) && !future ? 'miss' : '';
        return '<button type="button" class="' + cls + (d === today ? ' today' : '') + '" data-d="' + d + '"' + (future ? ' disabled' : '') +
          ' aria-pressed="' + L.isDone(h, d) + '" aria-label="' + d + '">' + Number(d.slice(8)) + '</button>';
      }).join('') + '</div><p class="muted small">Tap a day to tick or untick it.</p></section>';
    $app.innerHTML = html;
    document.getElementById('edit').onclick = function () { editHabit(h); };
    $app.querySelectorAll('[data-m]').forEach(function (b) {
      b.onclick = function () {
        var d = new Date(ui.month + '-01T00:00:00'); d.setMonth(d.getMonth() + Number(b.dataset.m));
        ui.month = L.ymd(d).slice(0, 7); renderHabit(id);
      };
    });
    $app.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { L.toggle(h, b.dataset.d); save(); renderHabit(id); }; });
  }

  // ---------- add / edit dialog ----------
  function editHabit(h) {
    var d = document.getElementById('dlg'), color = h ? h.color : L.COLORS[state.habits.length % L.COLORS.length], days = h ? h.days.slice() : L.EVERY_DAY.slice();
    d.innerHTML = '<form method="dialog" class="form"><h2>' + (h ? 'Edit habit' : 'New habit') + '</h2>' +
      '<label>Name<input name="hname" required maxlength="60" placeholder="e.g. Read 10 pages" value="' + esc(h ? h.name : '') + '"></label>' +
      '<fieldset><legend>Colour</legend><div class="swatches">' + L.COLORS.map(function (c) {
        return '<button type="button" data-color="' + c + '" style="--c:' + c + '" aria-pressed="' + (c === color) + '" aria-label="Colour ' + c + '"></button>';
      }).join('') + '</div></fieldset>' +
      '<fieldset><legend>Which days</legend><div class="wds">' + WD.map(function (w) {
        return '<button type="button" data-wd="' + w[0] + '" aria-pressed="' + (days.indexOf(w[0]) >= 0) + '" aria-label="' + WD_LONG[w[0]] + '">' + w[1] + '</button>';
      }).join('') + '</div></fieldset>' +
      '<div class="row">' + (h ? '<button type="button" class="btn danger" id="del">Delete</button>' : '') + '<span></span>' +
      '<button value="cancel" class="btn" formnovalidate>Cancel</button><button value="ok" class="btn primary">Save</button></div></form>';
    d.querySelectorAll('[data-color]').forEach(function (b) {
      b.onclick = function () { color = b.dataset.color; d.querySelectorAll('[data-color]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); };
    });
    d.querySelectorAll('[data-wd]').forEach(function (b) {
      b.onclick = function () {
        var n = Number(b.dataset.wd), i = days.indexOf(n);
        if (i >= 0 && days.length > 1) days.splice(i, 1); else if (i < 0) days.push(n);
        b.setAttribute('aria-pressed', days.indexOf(n) >= 0);
      };
    });
    var del = d.querySelector('#del');
    if (del) del.onclick = function () {
      if (!confirm('Delete "' + h.name + '" and all its history? This cannot be undone.')) return;
      state.habits = state.habits.filter(function (x) { return x !== h; }); save(); d.close(); location.hash = '#/'; route(); toast('Habit deleted');
    };
    // Save on submit rather than on the dialog's close event, which some browsers delay.
    d.querySelector('form').onsubmit = function (ev) {
      if (!ev.submitter || ev.submitter.value !== 'ok') return;
      var name = d.querySelector('[name=hname]').value.trim();
      if (!name) return;
      if (h) { h.name = name; h.color = color; h.days = days.slice().sort(); }
      else state.habits.push(L.newHabit(uid(), name, color, days, L.ymd(new Date())));
      save(); route();
    };
    d.returnValue = '';
    d.showModal();
  }

  function bindBackup() {
    var ex = document.getElementById('export');
    if (ex) ex.onclick = function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([L.exportJSON(state)], { type: 'application/json' }));
      a.download = 'habits-backup-' + today + '.json'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    };
    var im = document.getElementById('import');
    if (im) im.onchange = function () {
      var f = im.files[0]; if (!f) return;
      f.text().then(function (txt) {
        var r = L.importJSON(txt); im.value = '';
        if (!r.ok) { toast(r.reason === 'notHabits' ? 'That file is not a Habits backup.' : 'Could not read that file.'); return; }
        if (!confirm('Replace your habits with this backup (' + r.state.habits.length + ' habits)?')) return;
        state = r.state; save(); route(); toast('Backup restored');
      });
    };
  }

  function route() {
    var m = /^#\/h\/(.+)$/.exec(location.hash);
    if (m) renderHabit(m[1]); else renderToday();
  }
  addEventListener('hashchange', function () { ui.month = L.ymd(new Date()).slice(0, 7); route(); });
  addEventListener('storage', function (e) { if (e.key === KEY) { state = load(); route(); } });
  // Roll over to the new day if the app stays open past midnight.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && L.ymd(new Date()) !== today) { if (ui.day === today) ui.day = L.ymd(new Date()); route(); }
  });
  route();
})();
