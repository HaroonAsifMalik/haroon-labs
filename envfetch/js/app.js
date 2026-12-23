/* EnvFetch - envs in a password-locked vault, plus simple Office / Personal task lists.
   Envs are encrypted in this browser (AES-GCM, key from your password). Tasks are not secret,
   so they stay readable and their reminders work while the vault is locked. */
(function () {
  'use strict';
  var L = window.EnvLogic;
  var VAULT_KEY = 'envfetch.vault.v2', TASKS_KEY = 'envfetch.tasks.v2', UI_KEY = 'envfetch.ui.v2', OLD_KEY = 'envfetch.data.v1';
  var LOCK_AFTER = 5 * 60 * 1000;
  var $app = document.getElementById('app'), dlg = document.getElementById('dlg');
  var session = null; // { k, vault } while unlocked
  var tasks = loadTasks();
  var ui = loadUi();
  var revealed = {};
  var lastActive = Date.now(), hiddenAt = 0;

  // ---------- storage ----------
  function getBox() { try { return JSON.parse(localStorage.getItem(VAULT_KEY)); } catch (e) { return null; } }
  var saving = Promise.resolve();
  function persist() {
    var s = session;
    if (!s) return saving;
    saving = saving.then(function () { return L.seal(s.k, s.vault); }).then(function (box) {
      localStorage.setItem(VAULT_KEY, JSON.stringify(box));
    }).catch(function () { toast('Could not save. Browser storage may be full or blocked.'); });
    return saving;
  }
  function loadTasks() { try { return L.sanitizeTasks(JSON.parse(localStorage.getItem(TASKS_KEY))); } catch (e) { return []; } }
  function saveTasks() { try { localStorage.setItem(TASKS_KEY, JSON.stringify(tasks)); } catch (e) { toast('Could not save tasks.'); } }
  function loadUi() {
    var d = { tab: 'envs', project: '', env: '', list: 'office' };
    try { return Object.assign(d, JSON.parse(localStorage.getItem(UI_KEY)) || {}); } catch (e) { return d; }
  }
  function saveUi() { try { localStorage.setItem(UI_KEY, JSON.stringify({ tab: ui.tab, project: ui.project, env: ui.env, list: ui.list })); } catch (e) {} }

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  // Safe attribute value for a list of names (keys can contain any character).
  function ref(parts) { return encodeURIComponent(JSON.stringify(parts)); }
  function unref(s) { return JSON.parse(decodeURIComponent(s)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function today() { return L.ymd(new Date()); }
  var toastT;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2800);
  }
  function copy(text, label) {
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied ' + label); }, function () { toast('Could not copy. Select and copy it by hand.'); });
  }
  function download(name, text) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function oldData() {
    try { var j = JSON.parse(localStorage.getItem(OLD_KEY)); return j && j.projects && Object.keys(j.projects).length ? j : null; } catch (e) { return null; }
  }
  // Show a form in the dialog; onSubmit gets the form and returns false to keep it open.
  function ask(html, onSubmit, after) {
    dlg.innerHTML = '<form method="dialog" class="form">' + html + '</form>';
    var f = dlg.querySelector('form');
    f.onsubmit = function (ev) {
      if (!ev.submitter || ev.submitter.value !== 'ok') return;
      if (onSubmit(f) === false) ev.preventDefault();
    };
    if (after) after(f);
    dlg.showModal();
    var first = f.querySelector('input,textarea,select');
    if (first) first.focus();
  }
  function buttons(okLabel, extra) {
    return '<div class="row end">' + (extra || '') + '<span></span><button value="cancel" class="btn" formnovalidate>Cancel</button><button value="ok" class="btn primary">' + okLabel + '</button></div>';
  }

  // ---------- render ----------
  function render() {
    var openCount = tasks.filter(function (t) { return !t.done && ['overdue', 'today'].indexOf(L.bucket(t, today())) >= 0; }).length;
    var html = '<header class="top"><h1>EnvFetch</h1><nav class="tabs" aria-label="Sections">' +
      '<button type="button" data-tab="envs" aria-pressed="' + (ui.tab === 'envs') + '">Envs</button>' +
      '<button type="button" data-tab="tasks" aria-pressed="' + (ui.tab === 'tasks') + '">Tasks' + (openCount ? ' <span class="badge">' + openCount + '</span>' : '') + '</button></nav>' +
      (session ? '<button type="button" class="btn small" id="lock" title="Lock now">Lock</button>' : '') + '</header>';
    html += ui.tab === 'tasks' ? tasksView() : session ? envsView() : lockView();
    $app.innerHTML = html;
    $app.querySelectorAll('[data-tab]').forEach(function (b) { b.onclick = function () { ui.tab = b.dataset.tab; saveUi(); render(); }; });
    var lk = document.getElementById('lock');
    if (lk) lk.onclick = lock;
    if (ui.tab === 'tasks') bindTasks(); else if (session) bindEnvs(); else bindLock();
    document.title = ui.tab === 'tasks' ? (openCount ? '(' + openCount + ') ' : '') + 'Tasks - EnvFetch' : 'EnvFetch';
  }

  // ---------- lock screen ----------
  function lockView() {
    if (getBox()) {
      return '<form class="card lock" id="unlock"><div class="lockicon" aria-hidden="true">&#128274;</div><h2>Envs are locked</h2>' +
        '<p class="muted">Enter your EnvFetch password to see your envs. It locks again after 5 minutes of no use.</p>' +
        '<input type="password" name="pw" autocomplete="current-password" placeholder="Password" aria-label="Password" required>' +
        '<button class="btn primary wide">Unlock</button><p class="err" id="err" role="alert"></p></form>';
    }
    var old = oldData();
    return '<form class="card lock" id="setup"><div class="lockicon" aria-hidden="true">&#128272;</div><h2>Protect your envs</h2>' +
      '<p class="muted">Pick a password. Your envs are encrypted with it and stored only in this browser. ' +
      '<b>There is no reset:</b> if you forget it, the envs are gone, so keep an encrypted backup.</p>' +
      '<input type="password" name="pw" autocomplete="new-password" minlength="8" placeholder="New password (8+ characters)" aria-label="New password" required>' +
      '<input type="password" name="pw2" autocomplete="new-password" placeholder="Type it again" aria-label="Repeat password" required>' +
      (old ? '<label class="check"><input type="checkbox" name="old" checked> Move the envs of ' + Object.keys(old.projects).length + ' project' + (Object.keys(old.projects).length === 1 ? '' : 's') + ' from the old EnvFetch on this browser into the vault (old tasks are not kept)</label>' : '') +
      '<button class="btn primary wide">Create vault</button><p class="err" id="err" role="alert"></p></form>';
  }

  function bindLock() {
    var u = document.getElementById('unlock'), s = document.getElementById('setup'), err = document.getElementById('err');
    if (u) u.onsubmit = function (ev) {
      ev.preventDefault();
      var btn = u.querySelector('button'); btn.disabled = true; btn.textContent = 'Unlocking...'; err.textContent = '';
      L.open(getBox(), u.elements.pw.value).then(function (r) {
        session = r; lastActive = Date.now(); pickDefaults(); render();
      }, function (e) {
        btn.disabled = false; btn.textContent = 'Unlock';
        err.textContent = e.message === 'wrongPassword' ? 'Wrong password.' : 'This vault could not be opened.';
        u.elements.pw.select();
      });
    };
    if (s) s.onsubmit = function (ev) {
      ev.preventDefault();
      if (s.elements.pw.value !== s.elements.pw2.value) { err.textContent = 'The two passwords are different.'; return; }
      var btn = s.querySelector('button'); btn.disabled = true; btn.textContent = 'Creating...';
      var moveOld = s.elements.old && s.elements.old.checked;
      L.createKey(s.elements.pw.value).then(function (k) {
        session = { k: k, vault: L.newVault() };
        var moved = 0;
        if (moveOld) { moved = L.mergeProjects(session.vault, L.parseImport(localStorage.getItem(OLD_KEY))).projects; }
        return persist().then(function () {
          if (moveOld) ['envfetch.data.v1', 'envfetch.ui', 'envfetch.theme'].forEach(function (k2) { localStorage.removeItem(k2); });
          lastActive = Date.now(); pickDefaults(); render();
          toast(moved ? 'Vault created with ' + moved + ' projects' : 'Vault created');
        });
      });
    };
  }

  function lock() {
    session = null; revealed = {};
    if (dlg.open) dlg.close();
    render();
  }

  function pickDefaults() {
    var names = Object.keys(session.vault.projects).sort();
    if (names.indexOf(ui.project) < 0) ui.project = names[0] || '';
    var envs = ui.project ? Object.keys(session.vault.projects[ui.project].envs) : [];
    if (envs.indexOf(ui.env) < 0) ui.env = envs[0] || '';
    saveUi();
  }

  // ---------- envs ----------
  function valueCell(id, key, value) {
    var secret = L.isSensitive(key, value), shown = !secret || revealed[id];
    return '<span class="val' + (shown ? '' : ' masked') + '" title="' + (shown ? esc(value) : '') + '">' + (value === '' ? '<i>empty</i>' : shown ? esc(value) : '&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;') + '</span>' +
      (secret ? '<button type="button" class="ic" data-reveal="' + esc(id) + '" aria-label="' + (shown ? 'Hide ' : 'Show ') + esc(key) + '">' + (shown ? 'Hide' : 'Show') + '</button>' : '') +
      '<button type="button" class="ic" data-copy="' + esc(id) + '" aria-label="Copy ' + esc(key) + '">Copy</button>';
  }

  function envsView() {
    var v = session.vault, names = Object.keys(v.projects).sort();
    var html = '<div class="searchbar"><input type="search" id="q" placeholder="Search keys, e.g. zameen prod db" aria-label="Search keys" value="' + esc(ui.q || '') + '"></div>';
    if (ui.q) {
      var hits = L.search(v, ui.q);
      html += hits.length ? '<ul class="rows card">' + hits.slice(0, 200).map(function (h) {
        var id = ref([h.project, h.env, h.group, h.key]);
        return '<li><div class="kv"><small>' + esc(h.project) + ' &rsaquo; ' + esc(h.env) + ' &rsaquo; ' + esc(h.group) + '</small><code>' + esc(h.key) + '</code></div>' + valueCell(id, h.key, h.value) + '</li>';
      }).join('') + '</ul>' : '<p class="none">No keys match "' + esc(ui.q) + '".</p>';
      return html + vaultTools();
    }
    if (!names.length) {
      return html + '<div class="empty"><b>No projects yet</b><span>Import your EnvFetch project files (the <code>.json</code> files in your envfetch <code>projects</code> folder), or add a project by hand.</span>' +
        '<div class="row center"><label class="btn primary">Import project files<input type="file" class="import" accept=".json,application/json" multiple hidden></label>' +
        '<button type="button" class="btn" data-add="project">Add project</button></div></div>' + vaultTools();
    }
    html += '<nav class="chips" aria-label="Projects">' + names.map(function (n) {
      return '<button type="button" data-project="' + esc(n) + '" aria-pressed="' + (n === ui.project) + '">' + esc(n) + '</button>';
    }).join('') + '<button type="button" class="add" data-add="project">+ Project</button></nav>';
    var p = v.projects[ui.project], envs = Object.keys(p.envs);
    html += '<section class="card proj"><div class="ph"><h2>' + esc(ui.project) + '</h2><div class="row">' +
      '<button type="button" class="btn small" data-act="rename-project">Rename</button><button type="button" class="btn small danger" data-act="delete-project">Delete</button></div></div>';
    html += '<nav class="envtabs" aria-label="Environments">' + envs.map(function (e) {
      return '<button type="button" data-env="' + esc(e) + '" aria-pressed="' + (e === ui.env) + '">' + esc(e) + '</button>';
    }).join('') + '<button type="button" class="add" data-add="env">+ Env</button></nav>';
    if (!ui.env) return html + '<p class="none">Add an environment like local, dev or prod.</p></section>' + vaultTools();
    var env = p.envs[ui.env], groups = Object.keys(env);
    html += '<div class="row tools"><button type="button" class="btn small primary" data-add="var">+ Variable</button><button type="button" class="btn small" data-act="paste">Paste .env</button>' +
      '<button type="button" class="btn small" data-act="copy-env">Copy as .env</button><span></span><button type="button" class="btn small quiet" data-act="delete-env">Delete env</button></div>';
    html += groups.length ? groups.map(function (g) {
      var keys = Object.keys(env[g]);
      return '<div class="group"><h3>' + esc(g) + '</h3>' + (keys.length ? '<ul class="rows">' + keys.map(function (k) {
        var id = ref([ui.project, ui.env, g, k]);
        return '<li><button type="button" class="kv key" data-edit="' + ref([g, k]) + '" aria-label="Edit ' + esc(k) + '"><code>' + esc(k) + '</code></button>' + valueCell(id, k, env[g][k]) + '</li>';
      }).join('') + '</ul>' : '<p class="muted small">Nothing here yet.</p>') + '</div>';
    }).join('') : '<p class="none">No variables in ' + esc(ui.env) + ' yet.</p>';
    return html + '</section>' + vaultTools();
  }

  function vaultTools() {
    return '<details class="card tools-card"><summary>Vault &amp; backup</summary>' +
      '<p class="muted">Envs are encrypted with your password and never leave this browser. Locks after 5 minutes of no use.</p>' +
      '<div class="row"><label class="btn">Import project files<input type="file" class="import" accept=".json,application/json" multiple hidden></label>' +
      '<button type="button" class="btn" data-act="backup">Download encrypted backup</button>' +
      '<label class="btn">Restore backup<input type="file" id="restore" accept=".json,application/json" hidden></label></div>' +
      '<div class="row"><button type="button" class="btn" data-act="password">Change password</button><button type="button" class="btn danger" data-act="wipe">Delete vault</button></div></details>';
  }

  function findVal(id) {
    var p = unref(id), proj = session.vault.projects[p[0]];
    return proj && proj.envs[p[1]] && proj.envs[p[1]][p[2]] ? { key: p[3], value: proj.envs[p[1]][p[2]][p[3]] } : null;
  }

  function bindEnvs() {
    var q = document.getElementById('q');
    q.oninput = function () {
      var pos = q.selectionStart; ui.q = q.value; render();
      var nq = document.getElementById('q'); nq.focus(); nq.setSelectionRange(pos, pos);
    };
    $app.querySelectorAll('[data-project]').forEach(function (b) { b.onclick = function () { ui.project = b.dataset.project; ui.env = ''; pickDefaults(); render(); }; });
    $app.querySelectorAll('[data-env]').forEach(function (b) { b.onclick = function () { ui.env = b.dataset.env; saveUi(); render(); }; });
    $app.querySelectorAll('[data-reveal]').forEach(function (b) { b.onclick = function () { revealed[b.dataset.reveal] = !revealed[b.dataset.reveal]; render(); }; });
    $app.querySelectorAll('[data-copy]').forEach(function (b) { b.onclick = function () { var x = findVal(b.dataset.copy); if (x) copy(x.value, x.key); }; });
    $app.querySelectorAll('[data-edit]').forEach(function (b) { b.onclick = function () { var p = unref(b.dataset.edit); editVar(p[0], p[1]); }; });
    $app.querySelectorAll('[data-add]').forEach(function (b) {
      b.onclick = function () { ({ project: addProject, env: addEnv, 'var': function () { editVar(null, null); } })[b.dataset.add](); };
    });
    $app.querySelectorAll('[data-act]').forEach(function (b) { b.onclick = function () { ACTIONS[b.dataset.act](); }; });
    $app.querySelectorAll('input.import').forEach(function (i) { i.onchange = function () { importFiles(i.files); i.value = ''; }; });
    var rs = document.getElementById('restore');
    if (rs) rs.onchange = function () { restore(rs.files[0]); rs.value = ''; };
  }

  function addProject() {
    ask('<h2>New project</h2><label>Name<input name="n" required maxlength="64" placeholder="e.g. zameen" pattern="[A-Za-z0-9][A-Za-z0-9 _-]*"></label>' +
      '<label class="check"><input type="checkbox" name="std" checked> Start with local, dev and prod</label>' + buttons('Add'), function (f) {
      var n = L.cleanName(f.elements.n.value);
      if (!n) return false;
      if (session.vault.projects[n]) { toast(n + ' already exists'); return false; }
      session.vault.projects[n] = { envs: f.elements.std.checked ? { local: {}, dev: {}, prod: {} } : {} };
      ui.project = n; ui.env = ''; pickDefaults(); persist(); render();
    });
  }

  function addEnv() {
    ask('<h2>New environment</h2><label>Name<input name="n" required maxlength="32" placeholder="e.g. staging"></label>' + buttons('Add'), function (f) {
      var n = L.cleanName(f.elements.n.value), envs = session.vault.projects[ui.project].envs;
      if (!n) return false;
      if (envs[n]) { toast(n + ' already exists'); return false; }
      envs[n] = {}; ui.env = n; saveUi(); persist(); render();
    });
  }

  function editVar(group, key) {
    var env = session.vault.projects[ui.project].envs[ui.env], groups = Object.keys(env);
    var value = group ? env[group][key] : '';
    ask('<h2>' + (group ? 'Edit variable' : 'New variable') + '</h2><p class="muted small">' + esc(ui.project) + ' &rsaquo; ' + esc(ui.env) + '</p>' +
      '<label>Group<input name="g" list="groups" required maxlength="40" value="' + esc(group || groups[0] || 'vars') + '"></label>' +
      '<datalist id="groups">' + groups.map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '<option value="db"><option value="urls"><option value="vars"></datalist>' +
      '<label>Key<input name="k" required maxlength="128" spellcheck="false" autocapitalize="off" value="' + esc(key || '') + '" placeholder="DATABASE_URL"></label>' +
      '<label>Value<textarea name="v" rows="3" spellcheck="false" autocapitalize="off">' + esc(value) + '</textarea></label>' +
      buttons('Save', group ? '<button type="button" class="btn danger" id="delvar">Delete</button>' : ''), function (f) {
      var g = f.elements.g.value.trim(), k = f.elements.k.value.trim();
      if (!L.KEY_RE.test(k)) { toast('Keys use letters, numbers, _ . -'); return false; }
      if (group && (g !== group || k !== key)) delete env[group][key];
      (env[g] = env[g] || {})[k] = f.elements.v.value;
      persist(); render(); toast('Saved ' + k);
    }, function (f) {
      var d = f.querySelector('#delvar');
      if (d) d.onclick = function () {
        if (!confirm('Delete ' + key + ' from ' + ui.project + ' / ' + ui.env + '?')) return;
        delete env[group][key]; persist(); dlg.close(); render(); toast('Deleted ' + key);
      };
    });
  }

  var ACTIONS = {
    'rename-project': function () {
      ask('<h2>Rename project</h2><label>Name<input name="n" required maxlength="64" value="' + esc(ui.project) + '"></label>' + buttons('Rename'), function (f) {
        var n = L.cleanName(f.elements.n.value), P = session.vault.projects;
        if (!n || n === ui.project) return;
        if (P[n]) { toast(n + ' already exists'); return false; }
        P[n] = P[ui.project]; delete P[ui.project]; ui.project = n; saveUi(); persist(); render();
      });
    },
    'delete-project': function () {
      if (!confirm('Delete ' + ui.project + ' and all its envs? This cannot be undone.')) return;
      delete session.vault.projects[ui.project]; ui.project = ''; pickDefaults(); persist(); render(); toast('Project deleted');
    },
    'delete-env': function () {
      if (!confirm('Delete the ' + ui.env + ' environment of ' + ui.project + ' and all its variables?')) return;
      delete session.vault.projects[ui.project].envs[ui.env]; ui.env = ''; pickDefaults(); persist(); render();
    },
    'copy-env': function () { copy(L.toDotenv(session.vault.projects[ui.project].envs[ui.env]), ui.project + ' ' + ui.env + ' as .env'); },
    paste: function () {
      var env = session.vault.projects[ui.project].envs[ui.env];
      ask('<h2>Paste .env</h2><p class="muted small">Lines like <code>KEY=value</code> are added to ' + esc(ui.project) + ' &rsaquo; ' + esc(ui.env) + '. Same keys are overwritten.</p>' +
        '<label>Group<input name="g" required maxlength="40" value="' + esc(Object.keys(env)[0] || 'vars') + '"></label>' +
        '<label>.env text<textarea name="t" rows="8" spellcheck="false" autocapitalize="off" required></textarea></label>' + buttons('Add'), function (f) {
        var vars = L.parseDotenv(f.elements.t.value), g = f.elements.g.value.trim(), n = Object.keys(vars).length;
        if (!n) { toast('No KEY=value lines found'); return false; }
        env[g] = Object.assign(env[g] || {}, vars); persist(); render(); toast('Added ' + n + ' variables');
      });
    },
    backup: function () {
      persist().then(function () { download('envfetch-vault-' + today() + '.json', localStorage.getItem(VAULT_KEY)); toast('Backup downloaded. It needs your password to open.'); });
    },
    password: function () {
      ask('<h2>Change password</h2><label>New password<input type="password" name="a" minlength="8" required autocomplete="new-password"></label>' +
        '<label>Type it again<input type="password" name="b" required autocomplete="new-password"></label>' +
        '<p class="muted small">Old backups still open with the old password.</p>' + buttons('Change'), function (f) {
        if (f.elements.a.value !== f.elements.b.value) { toast('The two passwords are different'); return false; }
        L.createKey(f.elements.a.value).then(function (k) { session.k = k; return persist(); }).then(function () { toast('Password changed'); });
      });
    },
    wipe: function () {
      if (!confirm('Delete the vault and every env in it from this browser? Download a backup first if you might need them.')) return;
      if (!confirm('Really delete all envs? This cannot be undone.')) return;
      localStorage.removeItem(VAULT_KEY); session = null; revealed = {}; render(); toast('Vault deleted');
    }
  };

  function importFiles(files) {
    var all = {}, bad = [];
    Promise.all(Array.prototype.map.call(files, function (f) {
      return f.text().then(function (t) {
        try { Object.assign(all, L.parseImport(t, f.name)); } catch (e) { bad.push(f.name); }
      });
    })).then(function () {
      var n = Object.keys(all).length;
      if (!n) { toast(bad.length ? 'Those are not EnvFetch project files' : 'Nothing to import'); return; }
      var r = L.mergeProjects(session.vault, all);
      if (!ui.project) ui.project = Object.keys(all).sort()[0];
      pickDefaults(); persist(); render();
      toast('Imported ' + n + ' project' + (n > 1 ? 's' : '') + ' (' + r.keys + ' values)' + (bad.length ? ', skipped ' + bad.length + ' file(s)' : ''));
    });
  }

  function restore(file) {
    if (!file) return;
    file.text().then(function (t) {
      var box; try { box = JSON.parse(t); } catch (e) { toast('Could not read that file'); return; }
      if (!box || box.type !== 'vault') { toast('That is not an EnvFetch vault backup'); return; }
      ask('<h2>Restore backup</h2><p class="muted small">Enter the password this backup was made with. Its projects are added to your vault; same keys are overwritten.</p>' +
        '<label>Backup password<input type="password" name="pw" required autocomplete="off"></label><p class="err" id="rerr" role="alert"></p>' + buttons('Restore'), function (f) {
        L.open(box, f.elements.pw.value).then(function (r) {
          var m = L.mergeProjects(session.vault, r.vault.projects);
          dlg.close(); pickDefaults(); persist(); render(); toast('Restored ' + Object.keys(r.vault.projects).length + ' projects (' + m.keys + ' values)');
        }, function () { document.getElementById('rerr').textContent = 'Wrong password for this backup.'; });
        return false;
      });
    });
  }

  // ---------- tasks ----------
  var SECTION = { overdue: 'Overdue', today: 'Today', soon: 'Next 7 days', later: 'Later', none: 'No date', done: 'Done' };
  function dueLabel(t) {
    var b = L.bucket(t, today());
    if (!t.due || b === 'done') return '';
    if (b === 'today') return 'Today';
    var d = new Date(t.due + 'T00:00:00');
    return (b === 'overdue' ? 'Was due ' : '') + d.toLocaleDateString('en-GB', { weekday: b === 'soon' ? 'short' : undefined, day: 'numeric', month: 'short' });
  }
  function remindLabel(t) {
    var d = new Date(t.remind);
    return (t.remind.slice(0, 10) === today() ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ') + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  function tasksView() {
    var mine = tasks.filter(function (t) { return t.list === ui.list; }), sorted = L.sortTasks(mine, today());
    var count = function (l) { return tasks.filter(function (t) { return t.list === l && !t.done; }).length; };
    var html = '<div class="seg" role="group" aria-label="List"><button type="button" data-list="office" aria-pressed="' + (ui.list === 'office') + '">Office <span>' + count('office') + '</span></button>' +
      '<button type="button" data-list="personal" aria-pressed="' + (ui.list === 'personal') + '">Personal <span>' + count('personal') + '</span></button></div>';
    html += '<form class="card addtask" id="addtask" autocomplete="off"><input name="t" required maxlength="300" placeholder="Add ' + (ui.list === 'office' ? 'an office' : 'a personal') + ' task..." aria-label="Task">' +
      '<div class="row"><label class="mini">Due<input type="date" name="due"></label><label class="mini">Remind me<input type="datetime-local" name="rem"></label>' +
      '<button class="btn primary">Add</button></div></form>';
    if ('Notification' in window && Notification.permission === 'default') {
      html += '<div class="note"><span>Get reminder pop-ups, plus a check-in at 9am, 1pm and 6pm while EnvFetch is open.</span><button type="button" class="btn small" id="notif">Turn on</button></div>';
    }
    var open = sorted.filter(function (t) { return !t.done; }), done = sorted.filter(function (t) { return t.done; });
    if (!mine.length) return html + '<p class="none">No ' + ui.list + ' tasks. Add one above.</p>';
    var last = '';
    html += open.length ? open.map(function (t) {
      var b = L.bucket(t, today()), head = b !== last ? '<h3 class="sec b-' + b + '">' + SECTION[b] + '</h3>' : '';
      last = b;
      return head + taskRow(t, b);
    }).join('') : '<p class="none">All done here.</p>';
    if (done.length) html += '<details class="donebox"><summary>Done (' + done.length + ')</summary>' + done.slice(0, 50).map(function (t) { return taskRow(t, 'done'); }).join('') +
      '<button type="button" class="btn small quiet" id="cleardone">Clear done</button></details>';
    return html;
  }

  function taskRow(t, b) {
    var ring = !t.done && t.remind && t.remind <= L.localStamp(new Date());
    return '<div class="task b-' + b + '"><button type="button" class="tick" data-tick="' + t.id + '" aria-pressed="' + t.done + '" aria-label="' + (t.done ? 'Mark not done: ' : 'Mark done: ') + esc(t.title) + '"></button>' +
      '<button type="button" class="tt" data-task="' + t.id + '"><span>' + esc(t.title) + '</span><span class="meta">' +
      (dueLabel(t) ? '<i class="due">' + dueLabel(t) + '</i>' : '') + (t.remind && !t.done ? '<i class="bell' + (ring ? ' ring' : '') + '">&#128276; ' + remindLabel(t) + '</i>' : '') + '</span></button></div>';
  }

  function bindTasks() {
    $app.querySelectorAll('[data-list]').forEach(function (b) { b.onclick = function () { ui.list = b.dataset.list; saveUi(); render(); }; });
    var f = document.getElementById('addtask');
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var title = f.elements.t.value.trim();
      if (!title) return;
      tasks.push(L.newTask(uid(), title, ui.list, f.elements.due.value, f.elements.rem.value, Date.now()));
      saveTasks(); render(); document.querySelector('#addtask [name=t]').focus();
    };
    $app.querySelectorAll('[data-tick]').forEach(function (b) {
      b.onclick = function () {
        var t = tasks.filter(function (x) { return x.id === b.dataset.tick; })[0];
        t.done = !t.done; t.doneAt = t.done ? Date.now() : 0; saveTasks(); render();
      };
    });
    $app.querySelectorAll('[data-task]').forEach(function (b) { b.onclick = function () { editTask(b.dataset.task); }; });
    var n = document.getElementById('notif');
    if (n) n.onclick = function () { Notification.requestPermission().then(render); };
    var cd = document.getElementById('cleardone');
    if (cd) cd.onclick = function () {
      if (!confirm('Remove all done ' + ui.list + ' tasks?')) return;
      tasks = tasks.filter(function (t) { return !(t.done && t.list === ui.list); }); saveTasks(); render();
    };
  }

  function editTask(id) {
    var t = tasks.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    ask('<h2>Edit task</h2><label>Task<input name="t" required maxlength="300" value="' + esc(t.title) + '"></label>' +
      '<label>List<select name="l"><option value="office"' + (t.list === 'office' ? ' selected' : '') + '>Office</option><option value="personal"' + (t.list === 'personal' ? ' selected' : '') + '>Personal</option></select></label>' +
      '<div class="row"><label class="mini">Due<input type="date" name="due" value="' + t.due + '"></label><label class="mini">Remind me<input type="datetime-local" name="rem" value="' + t.remind + '"></label></div>' +
      '<div class="row snooze"><span class="muted small">Remind me in</span><button type="button" class="btn small" data-in="60">1 hour</button><button type="button" class="btn small" data-in="180">3 hours</button><button type="button" class="btn small" data-in="tomorrow">Tomorrow 9am</button></div>' +
      buttons('Save', '<button type="button" class="btn danger" id="deltask">Delete</button>'), function (f) {
      t.title = f.elements.t.value.trim() || t.title; t.list = f.elements.l.value; t.due = f.elements.due.value;
      if (f.elements.rem.value !== t.remind) { t.remind = f.elements.rem.value; t.notified = ''; }
      saveTasks(); render();
    }, function (f) {
      f.querySelector('#deltask').onclick = function () { tasks = tasks.filter(function (x) { return x !== t; }); saveTasks(); dlg.close(); render(); toast('Task deleted'); };
      f.querySelectorAll('[data-in]').forEach(function (b) {
        b.onclick = function () {
          var d = new Date();
          if (b.dataset.in === 'tomorrow') { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); } else d.setMinutes(d.getMinutes() + Number(b.dataset.in));
          f.elements.rem.value = L.localStamp(d);
        };
      });
    });
  }

  // ---------- reminders (only while EnvFetch is open in a tab or installed app) ----------
  function notify(title, body) {
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification(title, { body: body, icon: 'icon-192.png', tag: title }); return; } catch (e) {}
    }
    toast(title + ': ' + body);
  }
  function checkReminders() {
    tasks = loadTasks(); // another tab may have changed them
    var due = L.dueReminders(tasks, L.localStamp(new Date()));
    if (!due.length) return;
    due.forEach(function (t) { t.notified = t.remind; notify('Reminder (' + (t.list === 'office' ? 'Office' : 'Personal') + ')', t.title); });
    saveTasks();
    if (!dlg.open) render();
  }
  var CHECKINS = [[9, 'Morning'], [13, 'Noon'], [18, 'Evening']];
  function checkDigest() {
    var now = new Date(), slot = null;
    CHECKINS.forEach(function (c) { if (now.getHours() >= c[0]) slot = c; });
    if (!slot) return;
    var mark = today() + '@' + slot[0];
    if (localStorage.getItem('envfetch.digest') === mark) return;
    localStorage.setItem('envfetch.digest', mark);
    if (now.getHours() > slot[0] + 1) return; // opened long after the slot: don't nag about it
    var list = L.digest(tasks, today());
    if (list.length) notify(slot[1] + ' check-in: ' + list.length + ' task' + (list.length > 1 ? 's' : '') + ' due', list.slice(0, 3).map(function (t) { return '- ' + t.title; }).join('\n') + (list.length > 3 ? '\n+' + (list.length - 3) + ' more' : ''));
  }

  // ---------- auto-lock ----------
  ['pointerdown', 'keydown', 'scroll'].forEach(function (e) { addEventListener(e, function () { lastActive = Date.now(); }, { passive: true }); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (session && hiddenAt && Date.now() - hiddenAt > LOCK_AFTER) lock();
    checkReminders(); checkDigest();
  });
  setInterval(function () { if (session && Date.now() - lastActive > LOCK_AFTER) lock(); }, 15000);
  setInterval(function () { checkReminders(); checkDigest(); }, 20000);
  addEventListener('storage', function (e) {
    if (e.key === TASKS_KEY) { tasks = loadTasks(); if (ui.tab === 'tasks' && !dlg.open) render(); }
    if (e.key === VAULT_KEY && session) lock(); // changed in another tab: unlock again to see the latest
  });

  render();
  checkReminders(); checkDigest();
})();
