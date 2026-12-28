/* Haroon Labs alerts: prayer times, task reminders and habit check-ins, delivered as push notifications. */
(function () {
  'use strict';
  var APP = (location.pathname.match(/^\/(qada|habits|envfetch)\//) || [])[1];
  var sheet = document.getElementById('lb-sheet');
  if (!sheet) return;

  /* ---------- prayer times (standard solar formulas; University of Islamic Sciences, Karachi: Fajr and Isha 18 deg; Hanafi Asr) ---------- */
  var CITIES = { Karachi: [24.8607, 67.0011], Lahore: [31.5497, 74.3436], Islamabad: [33.6844, 73.0479], Rawalpindi: [33.5651, 73.0169], Peshawar: [34.0151, 71.5249], Quetta: [30.1798, 66.975], Faisalabad: [31.4504, 73.135], Multan: [30.1575, 71.5249], Hyderabad: [25.396, 68.3578], Sialkot: [32.4945, 74.5229] };
  var R = Math.PI / 180;
  function fix(a, b) { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; }
  function sunPos(jd) {
    var D = jd - 2451545, g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
    var L = fix(q + 1.915 * Math.sin(g * R) + 0.02 * Math.sin(2 * g * R), 360), e = 23.439 - 0.00000036 * D;
    var RA = Math.atan2(Math.cos(e * R) * Math.sin(L * R), Math.cos(L * R)) / R / 15;
    return { decl: Math.asin(Math.sin(e * R) * Math.sin(L * R)) / R, eqt: q / 15 - fix(RA, 24) };
  }
  function julian(y, m, d) { if (m <= 2) { y -= 1; m += 12; } var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4); return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5; }
  // Returns { fajr, sunrise, dhuhr, asr, maghrib, isha } as decimal local hours for the given date at lat/lng.
  function prayerHours(date, lat, lng, tz) {
    var jd = julian(date.getFullYear(), date.getMonth() + 1, date.getDate()) - lng / 360;
    function mid(t) { return fix(12 - sunPos(jd + t).eqt, 24); }
    function ang(a, t, ccw) {
      var d = sunPos(jd + t).decl, x = (-Math.sin(a * R) - Math.sin(d * R) * Math.sin(lat * R)) / (Math.cos(d * R) * Math.cos(lat * R));
      return mid(t) + (ccw ? -1 : 1) * Math.acos(Math.max(-1, Math.min(1, x))) / R / 15;
    }
    function asr(f, t) { var d = sunPos(jd + t).decl; return ang(-Math.atan(1 / (f + Math.tan(Math.abs(lat - d) * R))) / R, t); }
    var adj = tz - lng / 15;
    return { fajr: ang(18, 5 / 24, true) + adj, sunrise: ang(0.833, 6 / 24, true) + adj, dhuhr: mid(12 / 24) + adj + 1 / 60, asr: asr(2, 13 / 24) + adj, maghrib: ang(0.833, 18 / 24) + adj, isha: ang(18, 18 / 24) + adj };
  }
  function atHour(date, h) { var d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0); return d.getTime() + Math.round(h * 3600000); }
  function hm(ms) { return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  window.LabsPrayer = { prayerHours: prayerHours, CITIES: CITIES };

  /* ---------- settings ---------- */
  var SK = 'labs.alerts.' + APP;
  function load() { try { return JSON.parse(localStorage.getItem(SK)) || {}; } catch (e) { return {}; } }
  function store(s) { Storage.prototype.setItem.call(localStorage, SK, JSON.stringify(s)); }
  var S = load();
  var syncKey = function () { return localStorage.getItem('labs.sync.key') || ''; };
  function jget(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  /* ---------- reminder generators: each returns [{ id, at (ms), title, body, url }] for the next few days ---------- */
  var NAMES = { fajr: 'Fajr', dhuhr: 'Zuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };
  function citySpot() { return S.lat != null ? [S.lat, S.lng] : (CITIES[S.city || 'Karachi'] || CITIES.Karachi); }
  function qadaItems() {
    var out = [], spot = citySpot(), lead = Number(S.lead || 0), now = new Date();
    for (var i = 0; i < 4; i++) {
      var day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i), tz = -day.getTimezoneOffset() / 60, ph = prayerHours(day, spot[0], spot[1], tz);
      Object.keys(NAMES).forEach(function (k) {
        if (S.skip && S.skip[k]) return;
        var t = atHour(day, ph[k]);
        out.push({ id: 'qada:p:' + ymd(day) + ':' + k, at: t - lead * 60000, title: lead ? NAMES[k] + ' in ' + lead + ' minutes' : NAMES[k] + ' time', body: lead ? 'Time to get ready for ' + NAMES[k] + '.' : 'It is time for ' + NAMES[k] + '. May it be easy.', url: '/qada/#today' });
      });
      if (S.nudge) {
        var p = S.nudge.split(':'), t2 = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(p[0]), Number(p[1])).getTime();
        out.push({ id: 'qada:n:' + ymd(day), at: t2, title: 'A little qada today?', body: 'Even one prayer made up is a step forward.', url: '/qada/#today' });
      }
    }
    return out;
  }
  function habitItems() {
    var st = jget('habits-v1'), out = [], now = new Date(), tm = (S.time || '20:00').split(':');
    var habits = (st && st.habits) || [];
    for (var i = 0; i < 4; i++) {
      var day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i), key = ymd(day), wd = day.getDay();
      var due = habits.filter(function (h) { return key >= h.created && h.days.indexOf(wd) >= 0; });
      var left = due.filter(function (h) { return !h.done[key]; });
      if (!due.length || (i === 0 && !left.length)) continue;
      var n = i === 0 ? left.length : due.length;
      out.push({ id: 'habits:' + key, at: new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(tm[0]), Number(tm[1])).getTime(), title: 'Habit check-in', body: i === 0 ? (n === 1 ? '1 habit left for today: ' + left[0].name + '.' : n + ' habits left for today.') : 'Your habits are waiting for you today.', url: '/habits/' });
    }
    return out;
  }
  function envItems() {
    var tasks = jget('envfetch.tasks.v2'), out = [], now = Date.now(), tm = (S.dueTime || '09:00').split(':');
    (Array.isArray(tasks) ? tasks : (tasks && tasks.tasks) || []).forEach(function (t) {
      if (!t || t.done) return;
      if (t.remind) { var r = new Date(t.remind).getTime(); if (r > now - 120000) out.push({ id: 'env:r:' + t.id + ':' + t.remind, at: r, title: 'Reminder', body: t.title, url: '/envfetch/' }); }
      if (t.due && S.dueMorning !== false) {
        var d = new Date(t.due + 'T00:00:00'), at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(tm[0]), Number(tm[1])).getTime();
        if (at > now - 120000 && at < now + 5 * 86400000) out.push({ id: 'env:d:' + t.id + ':' + t.due, at: at, title: 'Due today', body: t.title, url: '/envfetch/' });
      }
    });
    return out;
  }
  var GEN = { qada: qadaItems, habits: habitItems, envfetch: envItems };

  /* ---------- push plumbing ---------- */
  function api(path, body) {
    return fetch(path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + syncKey() }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function toKey(b64) { var p = '='.repeat((4 - b64.length % 4) % 4), s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, function (c) { return c.charCodeAt(0); }); }
  function getSub() { return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }); }
  var supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  function schedule(extra) {
    if (!S.on || !syncKey() || !supported || Notification.permission !== 'granted') return Promise.resolve();
    return getSub().then(function (sub) {
      if (!sub) return;
      return api('/api/push/schedule', { app: APP, endpoint: sub.endpoint, items: GEN[APP]().concat(extra || []) });
    }).catch(function () {});
  }
  var timer;
  function queue() { clearTimeout(timer); timer = setTimeout(function () { schedule(); }, 3000); }

  function turnOn() {
    if (!supported) return Promise.reject(new Error('This browser cannot show push notifications.'));
    if (!syncKey()) return Promise.reject(new Error('Turn on Sync first (Sync row in the switcher). Alerts use the same key.'));
    return Notification.requestPermission().then(function (p) {
      if (p !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');
      return fetch('/api/push/key').then(function (r) { return r.json(); });
    }).then(function (k) {
      if (!k.publicKey) throw new Error(k.error || 'Server not ready yet');
      return navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(k.publicKey) }); });
    }).then(function (sub) { return api('/api/push/subscribe', { app: APP, sub: sub.toJSON() }); })
      .then(function () { S.on = true; store(S); return schedule(); });
  }
  function turnOff() {
    return getSub().then(function (sub) {
      S.on = false; store(S);
      if (!sub) return;
      var ep = sub.endpoint;
      return sub.unsubscribe().then(function () { return syncKey() ? api('/api/push/subscribe', { remove: true, endpoint: ep }) : null; }).catch(function () {});
    });
  }

  /* ---------- UI ---------- */
  var btn = document.createElement('button');
  btn.className = 'sync alerts'; btn.type = 'button';
  btn.innerHTML = '<span><b>Alerts</b><small id="lb-al-st"></small></span><span class="pill">&#128276;</span>';
  var hub = sheet.querySelector('a.hub'); sheet.insertBefore(btn, hub);
  function stat() { var e = document.getElementById('lb-al-st'); if (e) e.textContent = !GEN[APP] ? 'Not used by this app' : S.on ? 'On' : 'Off. Tap to set up'; }
  stat();
  var css = document.createElement('style');
  css.textContent = '#lb-sheet button.alerts{background:rgba(240,185,90,.14);color:#fdeccc}#lb-sheet button.alerts:hover{background:rgba(240,185,90,.24)}#lb-dlg label.f{display:block;margin:10px 0 4px;color:#9aa4dc;font-size:13px}#lb-dlg select,#lb-dlg input[type=time]{width:100%;min-height:44px;border-radius:12px;border:1.5px solid rgba(255,255,255,.2);background:#0b0f33;color:#fff;padding:0 10px;font:inherit}#lb-dlg .tl{margin:10px 0 0;padding:10px 12px;border-radius:12px;background:#0b0f33;color:#c9d0ff;font:13px/1.7 ui-monospace,Menlo,Consolas,monospace}#lb-dlg .ck{display:flex;align-items:center;gap:10px;margin:10px 0;color:#dfe4ff;font-size:14px}#lb-dlg .ck input{width:20px;height:20px}';
  document.head.appendChild(css);

  function field(id, label, html) { return '<label class="f" for="' + id + '">' + label + '</label>' + html; }
  function open() {
    var shell = document.getElementById('lb'); if (shell) shell.classList.remove('open');
    var d = document.createElement('div'); d.id = 'lb-dlg';
    function close() { d.remove(); }
    function view(msg) {
      var h = '<div class="box"><h3>Alerts</h3>';
      if (!GEN[APP]) { h += '<p>This app has no alerts. Alerts work in Qada, Habits and EnvFetch.</p><div class="row"><button class="b2" data-x>Close</button></div></div>'; d.innerHTML = h; d.querySelector('[data-x]').onclick = close; return; }
      var blurb = { qada: 'Get a gentle alert at each prayer time.', habits: 'A daily check-in that tells you how many habits are left.', envfetch: 'Alerts for task reminders and for tasks due today.' }[APP];
      h += '<p>' + blurb + '</p>';
      if (APP === 'qada') {
        h += field('al-city', 'City (for prayer times)', '<select id="al-city">' + Object.keys(CITIES).map(function (c) { return '<option' + (S.lat == null && (S.city || 'Karachi') === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '<option value="_geo"' + (S.lat != null ? ' selected' : '') + '>My location' + (S.lat != null ? ' (saved)' : '') + '</option></select>');
        h += field('al-lead', 'Alert me', '<select id="al-lead">' + [[0, 'At prayer time'], [10, '10 minutes before'], [15, '15 minutes before']].map(function (o) { return '<option value="' + o[0] + '"' + (Number(S.lead || 0) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>');
        h += '<label class="ck"><input type="checkbox" id="al-n"' + (S.nudge ? ' checked' : '') + '> Daily qada nudge at <input type="time" id="al-nt" value="' + (S.nudge || '21:00') + '" style="width:auto;min-height:36px"></label>';
        var spot = citySpot(), now = new Date(), ph = prayerHours(now, spot[0], spot[1], -now.getTimezoneOffset() / 60);
        h += '<div class="tl">Today: ' + Object.keys(NAMES).map(function (k) { return NAMES[k] + ' ' + hm(atHour(now, ph[k])); }).join('<br>Today: ').replace(/<br>Today: /g, '<br>') + '</div>';
        h = h.replace('<div class="tl">Today: ', '<div class="tl">Today<br>');
      }
      if (APP === 'habits') h += field('al-time', 'Check-in time', '<input type="time" id="al-time" value="' + (S.time || '20:00') + '">');
      if (APP === 'envfetch') h += '<label class="ck"><input type="checkbox" id="al-dm"' + (S.dueMorning !== false ? ' checked' : '') + '> Alert on the morning a task is due, at <input type="time" id="al-dt" value="' + (S.dueTime || '09:00') + '" style="width:auto;min-height:36px"></label>';
      h += '<p class="mut" style="margin-top:12px">' + (S.on ? 'Alerts are on for this app on this device.' : 'Off for this app on this device.') + '</p>';
      if (/iPhone|iPad/.test(navigator.userAgent) && !(navigator.standalone || matchMedia('(display-mode:standalone)').matches)) h += '<p class="err">On iPhone, add this app to your Home Screen first (Share, then Add to Home Screen), then open it from there.</p>';
      h += '<div class="row">' + (S.on ? '<button class="b1" data-save>Save</button><button class="b2" data-test>Send a test</button><button class="b2" data-off>Turn off</button>' : '<button class="b1" data-on>Turn on alerts</button>') + '<button class="b2" data-x>Close</button></div><p class="err" id="al-err">' + (msg || '') + '</p></div>';
      d.innerHTML = h;
      var q = function (s) { return d.querySelector(s); }, ge = function (id) { return d.querySelector('#' + id); };
      q('[data-x]').onclick = close;
      function read() {
        if (APP === 'qada') {
          var c = ge('al-city').value; if (c !== '_geo') { S.city = c; delete S.lat; delete S.lng; }
          S.lead = Number(ge('al-lead').value); S.nudge = ge('al-n').checked ? ge('al-nt').value : '';
        }
        if (APP === 'habits') S.time = ge('al-time').value || '20:00';
        if (APP === 'envfetch') { S.dueMorning = ge('al-dm').checked; S.dueTime = ge('al-dt').value || '09:00'; }
        store(S);
      }
      function geo() {
        var wantGeo = APP === 'qada' && ge('al-city').value === '_geo' && S.lat == null;
        if (!wantGeo) return Promise.resolve();
        return new Promise(function (res, rej) { navigator.geolocation.getCurrentPosition(function (p) { S.lat = p.coords.latitude; S.lng = p.coords.longitude; res(); }, function () { rej(new Error('Could not get your location. Pick a city instead.')); }, { timeout: 15000 }); });
      }
      if (q('[data-on]')) q('[data-on]').onclick = function () { geo().then(function () { read(); return turnOn(); }).then(function () { stat(); view('Alerts are on. You should get your first one at the next scheduled time.'); }).catch(function (e) { view(e.message); }); };
      if (q('[data-save]')) q('[data-save]').onclick = function () { geo().then(function () { read(); return schedule(); }).then(function () { view('Saved.'); }).catch(function (e) { view(e.message); }); };
      if (q('[data-off]')) q('[data-off]').onclick = function () { turnOff().then(function () { stat(); view('Alerts turned off.'); }); };
      if (q('[data-test]')) q('[data-test]').onclick = function () { schedule([{ id: 'test:' + Date.now(), at: Date.now() + 5000, title: 'Test alert', body: 'Alerts work on this device.', url: location.pathname }]).then(function () { view('Test sent. It arrives within about a minute.'); }); };
      if (q('#al-city')) ge('al-city').onchange = function () { if (ge('al-city').value !== '_geo') { read(); view(); } };
    }
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    document.body.appendChild(d); view();
  }
  btn.onclick = open;

  /* ---------- keep the schedule fresh ---------- */
  if (GEN[APP]) {
    var watch = { qada: ['qada-salah-tracker:data:v1'], habits: ['habits-v1'], envfetch: ['envfetch.tasks.v2'] }[APP];
    var prev = localStorage.setItem;
    localStorage.setItem = function (k, v) { prev.call(localStorage, k, v); if (S.on && watch.indexOf(k) >= 0) queue(); };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) queue(); });
    setInterval(function () { if (!document.hidden) schedule(); }, 6 * 3600000);
    queue();
  }
})();
