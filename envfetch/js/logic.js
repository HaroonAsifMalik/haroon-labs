/* EnvFetch - core logic (no DOM). Works in browser and Node (for tests). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EnvLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var APP_ID = 'envfetch';
  var ITERATIONS = 600000; // PBKDF2-SHA256, OWASP 2023 guidance
  var NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
  var KEY_RE = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;
  var LISTS = ['office', 'personal'];
  var SENSITIVE = /(secret|password|passwd|pwd|token|api[_-]?key|access[_-]?key|private|credential|auth|dsn|signature|salt|database_url)|(^|[_-])key($|[_-])/i;
  var URL_WITH_CREDS = /:\/\/[^/\s:@]+:[^/\s@]+@/;

  // ---------- vault: { projects: { name: { envs: { env: { group: { KEY: value } } } } } } ----------
  function newVault() { return { projects: {} }; }

  function cleanName(s) { return String(s || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64); }

  // One EnvFetch project file: everything except "project" is an environment.
  // Tasks, notes and commands are left behind on purpose.
  function projectFromFile(doc) {
    var envs = {};
    Object.keys(doc || {}).forEach(function (env) {
      if (env === 'project' || !doc[env] || typeof doc[env] !== 'object' || Array.isArray(doc[env])) return;
      envs[env] = {};
      Object.keys(doc[env]).forEach(function (group) {
        var g = doc[env][group];
        if (g && typeof g === 'object' && !Array.isArray(g)) {
          envs[env][group] = {};
          Object.keys(g).forEach(function (k) { envs[env][group][k] = g[k] == null ? '' : String(g[k]); });
        } else if (g != null && typeof g !== 'object') {
          (envs[env].vars = envs[env].vars || {})[group] = String(g);
        }
      });
    });
    return { envs: envs };
  }

  // Accepts a project file (name from the file name), an old EnvFetch backup, or old localStorage data.
  // Returns { name: project } without touching the vault.
  function parseImport(text, fileName) {
    var j = JSON.parse(text), out = {};
    if (j && j.app === APP_ID && j.data && j.data.projects) j = j.data;
    if (j && j.projects && typeof j.projects === 'object' && !j.project) {
      Object.keys(j.projects).forEach(function (n) {
        var p = j.projects[n]; var name = cleanName(n);
        if (name) out[name] = projectFromFile(p && p.doc ? p.doc : p);
      });
      return out;
    }
    if (j && j.project && typeof j.project === 'object') {
      var name = cleanName(String(fileName || 'project').replace(/\.json$/i, ''));
      if (name && name.charAt(0) !== '_') out[name] = projectFromFile(j);
      return out;
    }
    throw new Error('Not an EnvFetch project file');
  }

  // Imported values win over existing ones with the same key; nothing is deleted.
  function mergeProjects(vault, incoming) {
    var added = 0, keys = 0;
    Object.keys(incoming).forEach(function (n) {
      if (!vault.projects[n]) { vault.projects[n] = { envs: {} }; added++; }
      var envs = vault.projects[n].envs, inc = incoming[n].envs;
      Object.keys(inc).forEach(function (e) {
        envs[e] = envs[e] || {};
        Object.keys(inc[e]).forEach(function (g) {
          envs[e][g] = envs[e][g] || {};
          Object.keys(inc[e][g]).forEach(function (k) { envs[e][g][k] = inc[e][g][k]; keys++; });
        });
      });
    });
    return { projects: added, keys: keys };
  }

  function isSensitive(key, value) { return SENSITIVE.test(key) || URL_WITH_CREDS.test(String(value)); }

  // ---------- .env text ----------
  function parseDotenv(text) {
    var out = {};
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)\s*$/.exec(line);
      if (!m) return;
      var v = m[2];
      if (/^"(.*)"$/.test(v)) v = v.slice(1, -1).replace(/\\n/g, '\n').replace(/\\"/g, '"');
      else if (/^'(.*)'$/.test(v)) v = v.slice(1, -1);
      else v = v.replace(/\s+#.*$/, '');
      out[m[1]] = v;
    });
    return out;
  }

  function toDotenv(env) {
    var lines = [];
    Object.keys(env || {}).forEach(function (g) {
      lines.push('# ' + g);
      Object.keys(env[g]).forEach(function (k) {
        var v = String(env[g][k]);
        lines.push(k + '=' + (/[\s#"'\n]/.test(v) ? '"' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"' : v));
      });
    });
    return lines.join('\n') + '\n';
  }

  function search(vault, q) {
    // Every word must match somewhere in "project env group key", e.g. "zameen prod db".
    var words = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var hits = [];
    Object.keys(vault.projects).sort().forEach(function (p) {
      var envs = vault.projects[p].envs;
      Object.keys(envs).forEach(function (e) {
        Object.keys(envs[e]).forEach(function (g) {
          Object.keys(envs[e][g]).forEach(function (k) {
            var hay = (p + ' ' + e + ' ' + g + ' ' + k).toLowerCase();
            if (words.every(function (w) { return hay.indexOf(w) >= 0; })) hits.push({ project: p, env: e, group: g, key: k, value: envs[e][g][k] });
          });
        });
      });
    });
    return hits;
  }

  // ---------- encryption (WebCrypto: browser and Node 18+) ----------
  function subtle() { return (typeof crypto !== 'undefined' ? crypto : require('crypto').webcrypto); }
  function b64(buf) {
    var s = '', a = new Uint8Array(buf);
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
  }
  function unb64(s) {
    var bin = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary');
    var a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return a;
  }

  function deriveKey(password, salt, iterations) {
    var c = subtle();
    return c.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return c.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }

  // Returns { key, box } where box is what gets stored; the key stays in memory while unlocked.
  function createKey(password, iterations) {
    var salt = subtle().getRandomValues(new Uint8Array(16)), it = iterations || ITERATIONS;
    return deriveKey(password, salt, it).then(function (key) { return { key: key, salt: b64(salt), iterations: it }; });
  }

  function seal(k, data) {
    var iv = subtle().getRandomValues(new Uint8Array(12));
    return subtle().subtle.encrypt({ name: 'AES-GCM', iv: iv }, k.key, new TextEncoder().encode(JSON.stringify(data))).then(function (ct) {
      return { app: APP_ID, type: 'vault', v: 2, kdf: 'PBKDF2-SHA256', iterations: k.iterations, salt: k.salt, iv: b64(iv), data: b64(ct) };
    });
  }

  // Rejects with Error('wrongPassword') if the password doesn't match.
  function open(box, password) {
    if (!box || box.app !== APP_ID || box.type !== 'vault') return Promise.reject(new Error('notVault'));
    var k;
    return deriveKey(password, unb64(box.salt), box.iterations).then(function (key) {
      k = { key: key, salt: box.salt, iterations: box.iterations };
      return subtle().subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data));
    }).then(function (plain) {
      var v = JSON.parse(new TextDecoder().decode(plain));
      return { k: k, vault: v && v.projects ? v : newVault() };
    }, function (e) { throw e && e.message === 'notVault' ? e : new Error('wrongPassword'); });
  }

  // ---------- tasks (not secret; stored in plain localStorage so reminders work while locked) ----------
  function newTask(id, title, list, due, remind, now) {
    return { id: id, title: String(title).trim().slice(0, 300), list: LISTS.indexOf(list) >= 0 ? list : 'office', due: due || '', remind: remind || '', done: false, created: now, doneAt: 0, notified: '' };
  }

  // Bucket for sorting/labels: overdue, today, soon (next 7 days), later, none, done.
  function bucket(t, today) {
    if (t.done) return 'done';
    if (!t.due) return 'none';
    if (t.due < today) return 'overdue';
    if (t.due === today) return 'today';
    var d = new Date(today + 'T00:00:00'); d.setDate(d.getDate() + 7);
    return t.due <= ymd(d) ? 'soon' : 'later';
  }
  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  // Local "YYYY-MM-DDTHH:MM", the same shape as <input type="datetime-local">.
  function localStamp(d) { return ymd(d) + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  var ORDER = { overdue: 0, today: 1, soon: 2, later: 3, none: 4, done: 5 };
  function sortTasks(tasks, today) {
    return tasks.slice().sort(function (a, b) {
      var x = ORDER[bucket(a, today)] - ORDER[bucket(b, today)];
      if (x) return x;
      if (a.done) return (b.doneAt || 0) - (a.doneAt || 0);
      return (a.due || '9999').localeCompare(b.due || '9999') || (a.created || 0) - (b.created || 0);
    });
  }

  // Reminders that have come due and haven't been announced yet ("YYYY-MM-DDTHH:MM" strings compare in order).
  function dueReminders(tasks, nowLocal) {
    return tasks.filter(function (t) { return !t.done && t.remind && t.remind <= nowLocal && t.notified !== t.remind; });
  }

  // Open tasks worth a nudge at the morning / noon / evening check-in.
  function digest(tasks, today) {
    return sortTasks(tasks.filter(function (t) { var b = bucket(t, today); return b === 'overdue' || b === 'today'; }), today);
  }

  function sanitizeTasks(list) {
    return (Array.isArray(list) ? list : []).filter(function (t) { return t && String(t.title || '').trim(); }).map(function (t) {
      return {
        id: String(t.id || Math.random().toString(36).slice(2)), title: String(t.title).trim().slice(0, 300),
        list: LISTS.indexOf(t.list) >= 0 ? t.list : 'office', due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : '',
        remind: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t.remind) ? String(t.remind).slice(0, 16) : '', done: !!t.done,
        created: Number(t.created) || 0, doneAt: Number(t.doneAt) || 0, notified: String(t.notified || '')
      };
    });
  }

  return {
    APP_ID: APP_ID, ITERATIONS: ITERATIONS, NAME_RE: NAME_RE, KEY_RE: KEY_RE, LISTS: LISTS,
    newVault: newVault, cleanName: cleanName, projectFromFile: projectFromFile, parseImport: parseImport,
    mergeProjects: mergeProjects, isSensitive: isSensitive, parseDotenv: parseDotenv, toDotenv: toDotenv, search: search,
    createKey: createKey, seal: seal, open: open,
    ymd: ymd, localStamp: localStamp, newTask: newTask, bucket: bucket, sortTasks: sortTasks, dueReminders: dueReminders, digest: digest, sanitizeTasks: sanitizeTasks
  };
});
