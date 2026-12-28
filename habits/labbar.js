/* Haroon Labs launcher: one tap opens a sheet of big app tiles, on every app. */
(function () {
  var APPS = [
    { id: 'qada', name: 'Qada Salah', sub: 'Prayer tracker', href: '/qada/', c1: '#f6c978', c2: '#f0a64a',
      svg: '<path d="M44 8a26 26 0 1 0 12 40A22 22 0 0 1 44 8z" fill="currentColor"/>', vb: '0 0 64 64' },
    { id: 'envfetch', name: 'EnvFetch', sub: 'Envs and tasks', href: '/envfetch/', c1: '#ff9d6c', c2: '#ff6f6f',
      svg: '<path d="M13 2L4 14h7l-1 8 9-12h-7z" fill="currentColor"/>', vb: '0 0 24 24' },
    { id: 'nook', name: 'Nook', sub: 'Book shelf and reader', href: '/nook/', c1: '#cfe9c8', c2: '#8fcf9e',
      svg: '<path d="M4 4h4v16H4zM10 3h4v17h-4zM15.5 5.2l3.4-.9 3.6 14.5-3.4.9z" fill="currentColor"/>', vb: '0 0 24 24' },
    { id: 'spend', name: 'Spend', sub: 'Expenses and udhaar', href: '/spend/', c1: '#9be7f0', c2: '#4cc3d9',
      svg: '<path d="M3 7a3 3 0 0 1 3-3h12a2 2 0 0 1 2 2v1H6a1 1 0 0 0 0 2h15v9a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zm14 7a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z" fill="currentColor"/>', vb: '0 0 24 24' },
    { id: 'habits', name: 'Habits', sub: 'Daily habits and streaks', href: '/habits/', c1: '#d2caff', c2: '#a99cff',
      svg: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.4 14.4L6.2 12l1.6-1.6 2.8 2.8 5.6-5.6 1.6 1.6z" fill="currentColor"/>', vb: '0 0 24 24' }
  ];
  var path = location.pathname;
  var cur = APPS.filter(function (a) { return path.indexOf(a.href) === 0; })[0];
  function ico(a, s) { return '<svg width="' + s + '" height="' + s + '" viewBox="' + a.vb + '" aria-hidden="true">' + a.svg + '</svg>'; }

  var css = document.createElement('style');
  css.textContent =
    ':root{--labbar:44px}html{scroll-padding-top:var(--labbar)}body{padding-top:var(--labbar)!important}' +
    '.app{height:calc(100vh - var(--labbar))!important;height:calc(100dvh - var(--labbar))!important}' +
    '@media(max-width:860px){.app{height:auto!important;min-height:calc(100vh - var(--labbar))!important}}' +
    '#lb,#lb *{box-sizing:border-box}' +
    '#lb{position:fixed;top:0;left:0;right:0;height:var(--labbar);z-index:2147483000;display:flex;align-items:center;padding:0 10px;background:#0b0f33;font:600 14px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff;direction:ltr}' +
    '#lb-btn{display:inline-flex;align-items:center;gap:9px;height:34px;padding:0 12px 0 5px;border:0;border-radius:12px;background:rgba(255,255,255,.09);color:#fff;font:inherit;cursor:pointer;transition:background .15s,transform .15s}' +
    '#lb-btn:hover{background:rgba(255,255,255,.17)}#lb-btn:active{transform:scale(.97)}#lb-btn:focus-visible{outline:2px solid #f0b95a;outline-offset:2px}' +
    '#lb-btn .ic{width:26px;height:26px;border-radius:9px;display:grid;place-content:center;color:#10132e;background:linear-gradient(135deg,var(--a),var(--b))}' +
    '#lb-btn .ch{opacity:.7;transition:transform .2s}#lb.open #lb-btn .ch{transform:rotate(180deg)}' +
    '#lb-home{margin-inline-start:auto;color:#aeb6ee;text-decoration:none;font-size:13px;padding:8px 6px}#lb-home:hover{color:#fff}' +
    '#lb-scrim{position:fixed;inset:var(--labbar) 0 0 0;background:rgba(5,7,26,.55);backdrop-filter:blur(4px);opacity:0;pointer-events:none;transition:opacity .18s;z-index:2147482998}' +
    '#lb.open~#lb-scrim{opacity:1;pointer-events:auto}' +
    '#lb-sheet{position:fixed;top:calc(var(--labbar) + 6px);left:8px;right:8px;max-width:440px;z-index:2147482999;background:#121847;border:1px solid rgba(255,255,255,.12);border-radius:24px;padding:14px;box-shadow:0 30px 60px -20px #000;transform:translateY(-8px) scale(.98);transform-origin:top left;opacity:0;pointer-events:none;transition:transform .18s,opacity .18s;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '#lb.open~#lb-sheet{transform:none;opacity:1;pointer-events:auto}' +
    '#lb-sheet h2{margin:2px 4px 10px;font-size:12px;font-weight:700;color:#9aa4dc;letter-spacing:.02em}' +
    '#lb-sheet .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}' +
    '#lb-sheet a.t{position:relative;display:flex;flex-direction:column;gap:12px;min-height:118px;padding:14px;border-radius:18px;color:#10132e;text-decoration:none;background:linear-gradient(150deg,var(--a),var(--b));transition:transform .15s}' +
    '#lb-sheet a.t:hover{transform:translateY(-2px)}#lb-sheet a.t:active{transform:scale(.97)}#lb-sheet a:focus-visible{outline:3px solid #fff;outline-offset:2px}' +
    '#lb-sheet a.t b{display:block;font-size:16px;letter-spacing:-.01em;margin-top:auto}#lb-sheet a.t small{display:block;font-size:12px;font-weight:600;opacity:.75;margin-top:2px}' +
    '#lb-sheet a.t .here{position:absolute;top:10px;right:10px;font-size:11px;font-weight:800;background:#10132e;color:#fff;border-radius:99px;padding:4px 8px}' +
    '#lb-sheet a.hub{display:flex;align-items:center;gap:10px;margin-top:10px;padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.07);color:#dfe4ff;text-decoration:none;font-weight:700;font-size:14px}' +
    '#lb-sheet a.hub:hover{background:rgba(255,255,255,.14)}' +
    '#lb-sheet button.sync{display:flex;align-items:center;justify-content:space-between;width:100%;margin-top:10px;padding:12px 14px;border-radius:14px;border:0;background:rgba(70,209,171,.14);color:#dffaf0;font:inherit;text-align:left;cursor:pointer}' +
    '#lb-sheet button.sync b{display:block;font-size:14px}#lb-sheet button.sync small{display:block;font-size:12px;opacity:.8;margin-top:2px}#lb-sheet button.sync .pill{font-size:18px}#lb-sheet button.sync:hover{background:rgba(70,209,171,.24)}' +
    '#lb-dlg{position:fixed;inset:0;z-index:2147483001;display:grid;place-items:center;padding:16px;background:rgba(5,7,26,.7);backdrop-filter:blur(5px);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '#lb-dlg .box{width:100%;max-width:420px;background:#121847;color:#fff;border-radius:24px;padding:22px;box-shadow:0 30px 70px -20px #000;direction:ltr;text-align:left}' +
    '#lb-dlg h3{margin:0 0 8px;font-size:20px}#lb-dlg p{margin:0 0 14px;color:#c4cbf5;font-size:14px;line-height:1.45}#lb-dlg .mut,#lb-dlg .or{color:#9aa4dc;margin:12px 0 6px}#lb-dlg .err{color:#ff9b9b;margin:8px 0 0}' +
    '#lb-dlg .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}#lb-dlg button{font:inherit;font-weight:700;border:0;border-radius:14px;min-height:44px;padding:0 18px;cursor:pointer}' +
    '#lb-dlg .b1{background:linear-gradient(135deg,#f0b95a,#ff8a4c);color:#1c1503}#lb-dlg .b2{background:rgba(255,255,255,.1);color:#fff}' +
    '#lb-dlg input{width:100%;min-height:46px;border-radius:12px;border:1.5px solid rgba(255,255,255,.2);background:#0b0f33;color:#fff;padding:0 12px;font:inherit}' +
    '#lb-dlg .key{display:block;word-break:break-all;background:#0b0f33;border-radius:12px;padding:12px;font:13px/1.4 ui-monospace,Menlo,Consolas,monospace;color:#46d1ab;user-select:all}' +
    '@media(prefers-reduced-motion:reduce){#lb *,#lb-sheet,#lb-scrim{transition:none!important}}';
  document.head.appendChild(css);

  var a0 = cur || { name: 'Haroon Labs', c1: '#f0b95a', c2: '#ff6f8f', svg: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>', vb: '0 0 24 24' };
  var tiles = APPS.map(function (a) {
    return '<a class="t" href="' + a.href + '" style="--a:' + a.c1 + ';--b:' + a.c2 + '"' + (cur && cur.id === a.id ? ' aria-current="page"' : '') + '>' +
      (cur && cur.id === a.id ? '<span class="here">You are here</span>' : '') + ico(a, 30) + '<span><b>' + a.name + '</b><small>' + a.sub + '</small></span></a>';
  }).join('');

  var wrap = document.createDocumentFragment();
  var bar = document.createElement('div'); bar.id = 'lb';
  bar.innerHTML = '<button id="lb-btn" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="lb-sheet">' +
    '<span class="ic" style="--a:' + a0.c1 + ';--b:' + a0.c2 + '">' + ico(a0, 16) + '</span><span>' + a0.name + '</span>' +
    '<svg class="ch" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>' +
    '<a id="lb-home" href="/">Haroon Labs</a>';
  var scrim = document.createElement('div'); scrim.id = 'lb-scrim';
  var sheet = document.createElement('nav'); sheet.id = 'lb-sheet'; sheet.setAttribute('aria-label', 'Switch app');
  sheet.innerHTML = '<h2>Switch app</h2><div class="grid">' + tiles + '</div><button class="sync" id="lb-sync" type="button"><span><b>Sync</b><small id="lb-sync-st"></small></span><span class="pill">&#8635;</span></button><a class="hub" href="/">Back to the lab</a>';
  wrap.appendChild(bar); wrap.appendChild(scrim); wrap.appendChild(sheet);
  document.body.insertBefore(wrap, document.body.firstChild);

  var btn = document.getElementById('lb-btn');
  function set(open) { bar.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); if (open) sheet.querySelector('a').focus(); }
  btn.addEventListener('click', function () { set(!bar.classList.contains('open')); });
  scrim.addEventListener('click', function () { set(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && bar.classList.contains('open')) { set(false); btn.focus(); } });
  /* ---------------- Sync (Cloudflare D1 via /api/sync) ---------------- */
  // Each app keeps its data under one or more localStorage keys; every key becomes one synced record.
  var ADAPTERS = {
    qada: { 'state': 'qada-salah-tracker:data:v1' },
    spend: { 'state': 'spend-v1' },
    habits: { 'state': 'habits-v1' },
    envfetch: { 'tasks': 'envfetch.tasks.v2', 'vault': 'envfetch.vault.v2' }   // the vault is already encrypted with your password
  };
  function adRead(map) { var o = {}; Object.keys(map).forEach(function (id) { var v = localStorage.getItem(map[id]); if (v != null) o[id] = v; }); return o; }
  function adWrite(map, recs, set) { Object.keys(recs).forEach(function (id) { if (!map[id]) return; if (recs[id] === null) localStorage.removeItem(map[id]); else set(map[id], recs[id]); }); }
  var syncApp = cur && ADAPTERS[cur.id] ? cur.id : null;
  var CFG = 'labs.sync.key', STK = function () { return 'labs.sync.' + syncApp; };
  var setRaw = localStorage.setItem.bind(localStorage);
  var busy = false, timer = null, status = { text: '', at: 0 };

  function jget(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h) + ':' + s.length; }
  function syncKey() { return localStorage.getItem(CFG) || ''; }
  function genKey() { var a = new Uint8Array(24); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
  function setStatus(t, ok) { status = { text: t, at: Date.now(), ok: ok }; ['lb-sync-st', 'lb-sync-st2'].forEach(function (i) { var el = document.getElementById(i); if (el) el.textContent = statusLine(); }); }
  function statusLine() {
    if (!syncApp) return 'Not used by this app';
    if (!syncKey()) return 'Off. Tap to set up';
    return status.text || 'On';
  }

  function api(body) {
    return fetch('/api/sync', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + syncKey() }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ('HTTP ' + r.status)); e.status = r.status; throw e; } return j; }); });
  }

  function runSync(force) {
    if (!syncApp || !syncKey() || busy || !navigator.onLine) return Promise.resolve();
    busy = true; setStatus('Syncing…');
    var map = ADAPTERS[syncApp], st = jget(STK(), { seq: 0, recs: {} }), local = adRead(map), changes = [], round = 0;
    function attempt() {
      round++;
      Object.keys(local).forEach(function (id) {
        var h = hash(local[id]), r = st.recs[id];
        if (!r || r.hash !== h || force && !r) changes.push({ id: id, data: local[id], base: r ? r.rev : 0 });
      });
      Object.keys(st.recs).forEach(function (id) { if (!(id in local) && !st.recs[id].deleted) changes.push({ id: id, deleted: true, base: st.recs[id].rev }); });
      return api({ app: syncApp, since: st.seq, changes: changes }).then(function (res) {
        var pull = {}, resend = false, touched = false;
        res.applied.forEach(function (a) { var d = changes.filter(function (c) { return c.id === a.id; })[0]; st.recs[a.id] = { rev: a.rev, hash: d && d.deleted ? '' : hash(d.data), deleted: !!(d && d.deleted) }; });
        res.conflicts.forEach(function (c) {
          var dirtyAt = st.dirty && st.dirty[c.id] || 0;
          if (c.updated > dirtyAt) {            // other device is newer: keep a backup of ours, then take theirs
            if (local[c.id] != null) { try { setRaw('labs.sync.backup.' + syncApp + '.' + c.id, local[c.id]); } catch (e) {} }
            pull[c.id] = c;
          } else { st.recs[c.id] = { rev: c.rev, hash: '' }; resend = true; }
        });
        res.remote.forEach(function (c) { pull[c.id] = c; });
        var toWrite = {};
        Object.keys(pull).forEach(function (id) {
          var c = pull[id]; touched = true;
          if (c.deleted) { toWrite[id] = null; st.recs[id] = { rev: c.rev, hash: '', deleted: true }; }
          else { toWrite[id] = c.data; st.recs[id] = { rev: c.rev, hash: hash(c.data) }; }
        });
        st.seq = res.seq; st.dirty = {};
        setRaw(STK(), JSON.stringify(st));
        if (resend && round < 3) { changes = []; return attempt(); }
        if (touched) { adWrite(map, toWrite, setRaw); setRaw('labs.sync.reload', '1'); location.reload(); return; }
        setStatus('Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), true);
      });
    }
    return attempt().catch(function (e) {
      setStatus(e.status === 403 ? 'Wrong key. Open Sync to fix' : e.status === 503 ? 'Server not ready yet' : 'Offline. Will retry', false);
    }).then(function () { busy = false; });
  }

  function queue() { clearTimeout(timer); timer = setTimeout(function () { runSync(); }, 1500); }

  if (syncApp) {
    var map0 = ADAPTERS[syncApp], keyToId = {};
    Object.keys(map0).forEach(function (id) { keyToId[map0[id]] = id; });
    function mark(k) {
      if (!(k in keyToId) || !syncKey()) return;
      var st = jget(STK(), { seq: 0, recs: {} }); st.dirty = st.dirty || {}; st.dirty[keyToId[k]] = Date.now();
      Storage.prototype.setItem.call(localStorage, STK(), JSON.stringify(st)); queue();
    }
    localStorage.setItem = function (k, v) { Storage.prototype.setItem.call(localStorage, k, v); mark(k); };
    var rmItem = localStorage.removeItem.bind(localStorage);
    localStorage.removeItem = function (k) { rmItem(k); mark(k); };
    setRaw = function (k, v) { Storage.prototype.setItem.call(localStorage, k, v); };
    addEventListener('online', function () { runSync(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) runSync(); });
    setInterval(function () { if (!document.hidden) runSync(); }, 60000);
    if (syncKey()) setTimeout(runSync, 800);
    if (localStorage.getItem('labs.sync.reload')) { localStorage.removeItem('labs.sync.reload'); setStatus('Updated from your other device', true); }
  }

  /* sync dialog */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function openSync() {
    set(false);
    var d = document.createElement('div'); d.id = 'lb-dlg';
    function close() { d.remove(); }
    function view() {
      var k = syncKey();
      if (!syncApp) { d.innerHTML = '<div class="box"><h3>Sync</h3><p>Syncing is not available in this app. It works in Qada, Spend, Habits and EnvFetch.</p><div class="row"><button class="b2" data-x>Close</button></div></div>'; }
      else if (!k) {
        d.innerHTML = '<div class="box"><h3>Sync across your devices</h3><p>Your progress is saved to your own private database, so your phone and laptop stay the same. It works with one secret key. Keep it to yourself.</p>' +
          '<div class="row"><button class="b1" data-new>Create my key</button></div><p class="or">Already have a key from another device?</p>' +
          '<input id="lb-k" placeholder="Paste your key" autocomplete="off" autocapitalize="off" spellcheck="false"><div class="row"><button class="b2" data-have>Connect this device</button><button class="b2" data-x>Cancel</button></div><p class="err" id="lb-err"></p></div>';
      } else {
        d.innerHTML = '<div class="box"><h3>Sync is on</h3><p id="lb-sync-st2">' + esc(statusLine()) + '</p><p class="mut">Your key (add it on any new device):</p><code class="key">' + esc(k) + '</code>' +
          '<div class="row"><button class="b1" data-now>Sync now</button><button class="b2" data-copy>Copy key</button></div><div class="row"><button class="b2" data-off>Turn off on this device</button><button class="b2" data-x>Close</button></div></div>';
      }
      d.querySelectorAll('[data-x]').forEach(function (b) { b.onclick = close; });
      var q = function (s) { return d.querySelector(s); };
      if (q('[data-new]')) q('[data-new]').onclick = function () { setRaw(CFG, genKey()); view(); runSync(); };
      if (q('[data-have]')) q('[data-have]').onclick = function () {
        var v = q('#lb-k').value.trim();
        if (v.length < 24) { q('#lb-err').textContent = 'That key looks too short.'; return; }
        setRaw(CFG, v); setRaw(STK(), JSON.stringify({ seq: 0, recs: {} })); view(); runSync();
      };
      if (q('[data-now]')) q('[data-now]').onclick = function () { runSync().then(function () { var e = q('#lb-sync-st2'); if (e) e.textContent = statusLine(); }); };
      if (q('[data-copy]')) q('[data-copy]').onclick = function () { navigator.clipboard && navigator.clipboard.writeText(k).then(function () { q('[data-copy]').textContent = 'Copied'; }); };
      if (q('[data-off]')) q('[data-off]').onclick = function () { localStorage.removeItem(CFG); localStorage.removeItem(STK()); setStatus(''); view(); };
    }
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    document.body.appendChild(d); view();
  }
  var sb = document.getElementById('lb-sync');
  if (sb) { sb.onclick = openSync; document.getElementById('lb-sync-st').textContent = statusLine(); }
  if (cur && /^(qada|habits|envfetch)$/.test(cur.id)) { var al = document.createElement('script'); al.src = '/alerts.js'; document.body.appendChild(al); }
})();
