/* Spend - UI. All data stays in localStorage on this device. */
(function () {
  'use strict';
  var L = window.SpendLogic;
  var KEY = 'spend-v1';
  var $app = document.getElementById('app');
  var state = load();
  var today = L.ymd(new Date());
  var ui = { tab: 'money', month: L.monthOf(today), type: 'out', cat: L.OUT_CATS[0], dir: 'gave' };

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
  function money(n) { return L.fmtMoney(n, state.currency); }
  function monthName(ym) { return new Date(ym + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }
  function dayName(d) {
    if (d === today) return 'Today';
    if (d === L.ymd(new Date(Date.now() - 864e5))) return 'Yesterday';
    return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  var toastT;
  function toast(msg, action, fn) {
    var t = document.getElementById('toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (action ? '<button type="button">' + esc(action) + '</button>' : '');
    if (action) t.querySelector('button').onclick = function () { t.hidden = true; fn(); };
    t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, action ? 5000 : 2600);
  }

  // ---------- render ----------
  var TABS = [['money', 'Money'], ['udhaar', 'Udhaar'], ['backup', 'Backup']];
  function render() {
    today = L.ymd(new Date());
    $app.innerHTML = '<header class="top"><h1>Spend</h1><nav class="tabs" aria-label="Sections">' + TABS.map(function (t) {
      return '<button type="button" data-tab="' + t[0] + '" aria-pressed="' + (ui.tab === t[0]) + '">' + t[1] + '</button>';
    }).join('') + '</nav></header>' + (ui.tab === 'money' ? moneyView() : ui.tab === 'udhaar' ? udhaarView() : backupView());
    bind();
  }

  function moneyView() {
    var s = L.monthSummary(state.entries, ui.month), cats = ui.type === 'in' ? L.IN_CATS : L.OUT_CATS;
    if (cats.indexOf(ui.cat) < 0) ui.cat = cats[0];
    var max = s.byCat.length ? s.byCat[0].amount : 0;
    var html = '<form class="card add" id="add-entry" autocomplete="off">' +
      '<div class="seg" role="group" aria-label="Type"><button type="button" data-type="out" aria-pressed="' + (ui.type === 'out') + '">Spent</button>' +
      '<button type="button" data-type="in" aria-pressed="' + (ui.type === 'in') + '">Got</button></div>' +
      '<label class="amt"><span>' + esc(state.currency) + '</span><input name="amount" inputmode="decimal" placeholder="0" aria-label="Amount" required></label>' +
      '<div class="chips" role="group" aria-label="Category">' + cats.map(function (c) {
        return '<button type="button" data-cat="' + esc(c) + '" aria-pressed="' + (ui.cat === c) + '">' + esc(c) + '</button>';
      }).join('') + '</div>' +
      '<div class="row"><input name="note" placeholder="Note (optional)" aria-label="Note" maxlength="200">' +
      '<input name="date" type="date" value="' + today + '" max="' + today + '" aria-label="Date" required></div>' +
      '<button class="btn primary wide">Add</button></form>';

    html += '<div class="month"><button type="button" class="btn ghost" data-month="-1" aria-label="Previous month">&lsaquo;</button><h2>' + monthName(ui.month) + '</h2>' +
      '<button type="button" class="btn ghost" data-month="1" aria-label="Next month"' + (ui.month >= L.monthOf(today) ? ' disabled' : '') + '>&rsaquo;</button></div>';
    html += '<div class="stats"><div><span>Spent</span><b class="neg">' + money(s.out) + '</b></div><div><span>Got</span><b class="pos">' + money(s.in) + '</b></div>' +
      '<div><span>Left</span><b class="' + (s.left < 0 ? 'neg' : '') + '">' + money(s.left) + '</b></div></div>';
    if (s.byCat.length) {
      html += '<section class="card"><h3>Where it went</h3><ul class="bars">' + s.byCat.map(function (c) {
        return '<li><span>' + esc(c.cat) + '</span><i style="--w:' + Math.max(2, (c.amount / max) * 100) + '%"></i><b>' + money(c.amount) + '</b></li>';
      }).join('') + '</ul></section>';
    }
    var days = L.groupByDay(state.entries, ui.month);
    html += days.length ? days.map(function (d) {
      return '<section class="day"><h3><span>' + dayName(d.date) + '</span>' + (d.out ? '<span>' + money(d.out) + '</span>' : '') + '</h3><ul>' + d.items.map(function (e) {
        return '<li><div><b>' + esc(e.cat) + '</b>' + (e.note ? '<small>' + esc(e.note) + '</small>' : '') + '</div>' +
          '<span class="' + (e.type === 'in' ? 'pos' : '') + '">' + (e.type === 'in' ? '+' : '') + money(e.amount) + '</span>' +
          '<button type="button" class="x" data-del="' + e.id + '" aria-label="Delete ' + esc(e.cat) + ' ' + money(e.amount) + '">&times;</button></li>';
      }).join('') + '</ul></section>';
    }).join('') : '<p class="none">Nothing added for ' + monthName(ui.month) + ' yet.</p>';
    return html;
  }

  function udhaarView() {
    var people = L.udhaarBalances(state.udhaar), names = {};
    state.udhaar.forEach(function (u) { names[u.person] = 1; });
    var html = '<form class="card add" id="add-udhaar" autocomplete="off">' +
      '<div class="seg" role="group" aria-label="Direction"><button type="button" data-dir="gave" aria-pressed="' + (ui.dir === 'gave') + '">I gave</button>' +
      '<button type="button" data-dir="took" aria-pressed="' + (ui.dir === 'took') + '">I took</button></div>' +
      '<input name="person" placeholder="Person" aria-label="Person" list="people" required maxlength="60">' +
      '<datalist id="people">' + Object.keys(names).map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      '<label class="amt"><span>' + esc(state.currency) + '</span><input name="amount" inputmode="decimal" placeholder="0" aria-label="Amount" required></label>' +
      '<input name="note" placeholder="Note (optional)" aria-label="Note" maxlength="200">' +
      '<button class="btn primary wide">Add</button></form>';
    var owed = 0, owe = 0;
    people.forEach(function (p) { if (p.balance > 0) owed += p.balance; else owe -= p.balance; });
    html += '<div class="stats two"><div><span>People owe you</span><b class="pos">' + money(owed) + '</b></div><div><span>You owe</span><b class="neg">' + money(owe) + '</b></div></div>';
    html += people.length ? people.map(function (p) {
      return '<section class="card person"><div class="ph"><div><b>' + esc(p.person) + '</b><small>' + (p.balance > 0 ? 'owes you' : 'you owe') + '</small></div>' +
        '<span class="' + (p.balance > 0 ? 'pos' : 'neg') + '">' + money(Math.abs(p.balance)) + '</span></div><ul>' + p.items.map(function (u) {
          return '<li><span>' + (u.dir === 'gave' ? 'You gave' : 'You took') + (u.note ? ' &middot; ' + esc(u.note) : '') + (u.date ? ' &middot; ' + dayName(u.date) : '') + '</span><span>' + money(u.amount) + '</span></li>';
        }).join('') + '</ul><button type="button" class="btn" data-settle="' + esc(p.person) + '">Settle up</button></section>';
    }).join('') : '<p class="none">No open udhaar. Add money you lent or borrowed above.</p>';
    return html;
  }

  function backupView() {
    return '<section class="card"><h3>Currency</h3><form id="cur" class="row"><input name="currency" value="' + esc(state.currency) + '" maxlength="6" aria-label="Currency symbol"><button class="btn">Save</button></form></section>' +
      '<section class="card"><h3>Backup</h3><p class="muted">Your data lives only in this browser. Download a backup now and then, and keep it somewhere safe (Drive, email to yourself).</p>' +
      '<div class="row"><button type="button" class="btn primary" id="export">Download backup</button><label class="btn">Restore from file<input type="file" id="import" accept=".json,application/json" hidden></label></div>' +
      '<p class="muted small">' + state.entries.length + ' entries, ' + state.udhaar.length + ' udhaar records.</p></section>' +
      '<section class="card"><h3>Start over</h3><button type="button" class="btn danger" id="wipe">Delete all data</button></section>';
  }

  // ---------- events ----------
  function bind() {
    $app.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { ui.tab = b.dataset.tab; render(); }; });
    $app.querySelectorAll('[data-type]').forEach(function (b) { b.onclick = function () { ui.type = b.dataset.type; keepForm(render); }; });
    $app.querySelectorAll('[data-dir]').forEach(function (b) { b.onclick = function () { ui.dir = b.dataset.dir; keepForm(render); }; });
    $app.querySelectorAll('[data-cat]').forEach(function (b) {
      b.onclick = function () {
        ui.cat = b.dataset.cat;
        $app.querySelectorAll('[data-cat]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      };
    });
    $app.querySelectorAll('[data-month]').forEach(function (b) { b.onclick = function () { ui.month = L.addMonths(ui.month, Number(b.dataset.month)); keepForm(render); }; });
    $app.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () {
        var i = state.entries.findIndex(function (e) { return e.id === b.dataset.del; });
        if (i < 0) return;
        var gone = state.entries.splice(i, 1)[0]; save(); keepForm(render);
        toast('Deleted ' + gone.cat + ' ' + money(gone.amount), 'Undo', function () { state.entries.push(gone); save(); keepForm(render); });
      };
    });
    $app.querySelectorAll('[data-settle]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Mark everything with ' + b.dataset.settle + ' as settled?')) return;
        L.settlePerson(state.udhaar, b.dataset.settle); save(); render(); toast('Settled with ' + b.dataset.settle);
      };
    });

    var fe = document.getElementById('add-entry');
    if (fe) fe.onsubmit = function (ev) {
      ev.preventDefault();
      var amount = L.parseAmount(fe.elements.amount.value);
      if (!amount) { fe.elements.amount.focus(); toast('Enter an amount'); return; }
      state.entries.push({ id: uid(), type: ui.type, amount: amount, cat: ui.cat, note: fe.elements.note.value.trim(), date: fe.elements.date.value || today, at: Date.now() });
      save(); ui.month = L.monthOf(fe.elements.date.value || today); render();
      toast((ui.type === 'in' ? 'Added ' : 'Spent ') + money(amount) + ' on ' + ui.cat);
      document.querySelector('#add-entry [name=amount]').focus();
    };
    var fu = document.getElementById('add-udhaar');
    if (fu) fu.onsubmit = function (ev) {
      ev.preventDefault();
      var amount = L.parseAmount(fu.elements.amount.value), person = fu.elements.person.value.trim();
      if (!person) { fu.elements.person.focus(); return; }
      if (!amount) { fu.elements.amount.focus(); toast('Enter an amount'); return; }
      state.udhaar.push({ id: uid(), person: person, dir: ui.dir, amount: amount, note: fu.elements.note.value.trim(), date: today, settled: false });
      save(); render(); toast(ui.dir === 'gave' ? person + ' owes you ' + money(amount) + ' more' : 'You owe ' + person + ' ' + money(amount) + ' more');
    };

    var cur = document.getElementById('cur');
    if (cur) cur.onsubmit = function (ev) { ev.preventDefault(); state.currency = cur.elements.currency.value.trim(); save(); toast('Saved'); };
    var ex = document.getElementById('export');
    if (ex) ex.onclick = function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([L.exportJSON(state)], { type: 'application/json' }));
      a.download = 'spend-backup-' + today + '.json'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    };
    var im = document.getElementById('import');
    if (im) im.onchange = function () {
      var f = im.files[0]; if (!f) return;
      f.text().then(function (txt) {
        var r = L.importJSON(txt); im.value = '';
        if (!r.ok) { toast(r.reason === 'notSpend' ? 'That file is not a Spend backup.' : 'Could not read that file.'); return; }
        if (!confirm('Replace your data with this backup (' + r.state.entries.length + ' entries, ' + r.state.udhaar.length + ' udhaar)?')) return;
        state = r.state; save(); render(); toast('Backup restored');
      });
    };
    var wipe = document.getElementById('wipe');
    if (wipe) wipe.onclick = function () {
      if (!confirm('Delete all entries and udhaar from this browser? Download a backup first if you might need them.')) return;
      state = L.newState(); save(); render(); toast('All data deleted');
    };
  }

  // Re-render without losing what's typed in the add form.
  function keepForm(fn) {
    var f = $app.querySelector('form.add'), vals = {};
    if (f) Array.prototype.forEach.call(f.elements, function (el) { if (el.name) vals[el.name] = el.value; });
    fn();
    f = $app.querySelector('form.add');
    if (f) Object.keys(vals).forEach(function (k) { if (f.elements[k]) f.elements[k].value = vals[k]; });
  }

  addEventListener('storage', function (e) { if (e.key === KEY) { state = load(); render(); } });
  render();
})();
