/* Nook - a simple offline shelf and reader for your own EPUB and PDF files. */
(function () {
  'use strict';
  var L = window.NookLogic;
  var $app = document.getElementById('app');
  var books = [];
  var settings = loadSettings();
  var view = { filter: 'all', query: '' };
  var reader = null; // the open book's reader, see openReader()

  // ---------- storage: IndexedDB for books and files, localStorage for settings ----------
  var dbp = new Promise(function (res, rej) {
    var r = indexedDB.open('nook', 1);
    r.onupgradeneeded = function () {
      r.result.createObjectStore('books', { keyPath: 'id' });
      r.result.createObjectStore('files', { keyPath: 'id' });
    };
    r.onsuccess = function () { res(r.result); };
    r.onerror = function () { rej(r.error); };
  });
  function tx(store, mode, fn) {
    return dbp.then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(store, mode), out = fn(t.objectStore(store));
        t.oncomplete = function () { res(out && out.result); };
        t.onerror = function () { rej(t.error); };
      });
    });
  }
  var db = {
    all: function () { return tx('books', 'readonly', function (s) { return s.getAll(); }); },
    put: function (b) { return tx('books', 'readwrite', function (s) { s.put(b); }); },
    file: function (id) { return tx('files', 'readonly', function (s) { return s.get(id); }); },
    putFile: function (id, blob) { return tx('files', 'readwrite', function (s) { s.put({ id: id, blob: blob }); }); },
    del: function (id) {
      return tx('books', 'readwrite', function (s) { s.delete(id); })
        .then(function () { return tx('files', 'readwrite', function (s) { s.delete(id); }); });
    }
  };
  function save(b) { return db.put(b).catch(function () { toast('Could not save. Is storage full?'); }); }

  function loadSettings() {
    try { var s = JSON.parse(localStorage.getItem('nook-settings')); if (s) return s; } catch (e) {}
    return { theme: 'paper', font: 18 };
  }
  function saveSettings() { try { localStorage.setItem('nook-settings', JSON.stringify(settings)); } catch (e) {} }

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  var toastT;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 2600);
  }
  var urls = {};
  function coverUrl(b) {
    if (!b.cover) return '';
    if (!urls[b.id]) urls[b.id] = URL.createObjectURL(b.cover);
    return urls[b.id];
  }
  var pdfjsP;
  function pdfjs() {
    if (!pdfjsP) pdfjsP = import(new URL('vendor/pdf.min.mjs', location.href).href).then(function (m) {
      m.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', location.href).href;
      return m;
    });
    return pdfjsP;
  }
  // pdf.js fetches these only when a PDF needs them: cmaps for CJK and other
  // CID-font text, standard fonts for non-embedded fonts, wasm for JPX/JBIG2 images.
  function openPdf(pdf, buf) {
    var base = new URL('vendor/pdfjs/', location.href).href;
    return pdf.getDocument({
      data: new Uint8Array(buf), cMapUrl: base + 'cmaps/', cMapPacked: true,
      standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/'
    });
  }

  // ---------- adding books ----------
  function addFiles(files) {
    var list = Array.prototype.filter.call(files, function (f) { return L.fileType(f.name); });
    if (!list.length) { toast('Nook reads EPUB and PDF files.'); return; }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    toast(list.length > 1 ? 'Adding ' + list.length + ' books...' : 'Adding book...');
    list.reduce(function (p, f) { return p.then(function () { return addFile(f); }); }, Promise.resolve())
      .then(function () { view.filter = 'all'; renderLibrary(); toast(list.length > 1 ? 'Books added' : 'Added to your shelf'); });
  }

  function addFile(f) {
    var b = L.newBook(uid(), f.name, Date.now());
    return f.arrayBuffer().then(function (buf) {
      return (b.type === 'epub' ? epubMeta(buf) : pdfMeta(buf)).catch(function (e) { console.warn('Nook: could not read book details', e); return {}; }).then(function (m) {
        if (m.title) b.title = m.title;
        if (m.author) b.author = m.author;
        if (m.cover) b.cover = m.cover;
        return db.putFile(b.id, f).then(function () { return db.put(b); });
      });
    }).then(function () { books.push(b); }, function () { toast('Could not add ' + f.name); });
  }

  function epubMeta(buf) {
    var book = window.ePub(buf);
    return book.ready.then(function () { return book.loaded.metadata; }).then(function (md) {
      return book.coverUrl().then(function (u) {
        return u ? fetch(u).then(function (r) { return r.blob(); }) : null;
      }).catch(function () { return null; }).then(function (cover) {
        book.destroy();
        return { title: (md.title || '').trim(), author: (md.creator || '').trim(), cover: cover };
      });
    });
  }

  function pdfMeta(buf) {
    var task;
    return pdfjs().then(function (pdf) {
      task = openPdf(pdf, buf.slice(0));
      return task.promise;
    }).then(function (doc) {
      return Promise.all([doc.getMetadata().catch(function () { return {}; }), doc.getPage(1)]).then(function (r) {
        var info = (r[0] && r[0].info) || {}, page = r[1];
        var vp = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: 320 / vp.width });
        var c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
        return page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: v }).promise.then(function () {
          return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.8); });
        }).then(function (cover) {
          task.destroy();
          return { author: (info.Author || '').trim(), cover: cover };
        });
      });
    });
  }

  // ---------- library ----------
  var TABS = [['all', 'All'], ['reading', 'Reading'], ['want', 'Want to read'], ['finished', 'Finished']];
  var STATUS_LABEL = { want: 'Want to read', reading: 'Reading', finished: 'Finished' };

  function renderLibrary() {
    document.title = 'Nook';
    var c = L.counts(books), list = L.filterBooks(books, view.filter, view.query);
    var html = '<header class="top"><div><h1>Nook</h1><p class="sub">Your books, on this device. Nothing is uploaded.</p></div>' +
      '<label class="btn primary">Add book<input type="file" id="pick" accept=".epub,.pdf,application/epub+zip,application/pdf" multiple hidden></label></header>';
    if (!books.length) {
      html += '<label class="empty" for="pick2"><b>Add your first book</b><span>Pick or drop an EPUB or PDF file. It stays in this browser and works offline.</span>' +
        '<input type="file" id="pick2" accept=".epub,.pdf,application/epub+zip,application/pdf" multiple hidden></label>';
    } else {
      html += '<div class="bar"><nav class="tabs" aria-label="Filter books">' + TABS.map(function (t) {
        return '<button type="button" data-filter="' + t[0] + '"' + (view.filter === t[0] ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' + t[1] + ' <span>' + c[t[0]] + '</span></button>';
      }).join('') + '</nav><input type="search" id="q" placeholder="Search title or author" value="' + esc(view.query) + '" aria-label="Search books"></div>';
      html += list.length ? '<ul class="grid">' + list.map(card).join('') + '</ul>' : '<p class="none">No books here yet.</p>';
    }
    $app.innerHTML = html;
    $app.querySelectorAll('input[type=file]').forEach(function (i) { i.onchange = function () { addFiles(i.files); i.value = ''; }; });
    $app.querySelectorAll('[data-filter]').forEach(function (b) { b.onclick = function () { view.filter = b.dataset.filter; renderLibrary(); }; });
    var q = document.getElementById('q');
    if (q) q.oninput = function () { view.query = q.value; renderGridOnly(); };
  }

  function renderGridOnly() {
    var list = L.filterBooks(books, view.filter, view.query), old = $app.querySelector('.grid, .none');
    var el = document.createElement('div');
    el.innerHTML = list.length ? '<ul class="grid">' + list.map(card).join('') + '</ul>' : '<p class="none">No books match.</p>';
    if (old) old.replaceWith(el.firstChild);
  }

  function card(b) {
    var cov = coverUrl(b);
    return '<li class="book"><a href="#/read/' + b.id + '" class="cover' + (cov ? '' : ' plain') + '">' +
      (cov ? '<img src="' + cov + '" alt="" loading="lazy">' : '<span>' + esc(b.title) + '</span>') +
      (b.status === 'reading' ? '<i class="prog" style="--p:' + b.pct + '%"></i>' : '') + '</a>' +
      '<div class="meta"><a href="#/read/' + b.id + '" class="t">' + esc(b.title) + '</a>' +
      '<span class="a">' + esc(b.author || b.type.toUpperCase()) + '</span>' +
      '<span class="s">' + (b.status === 'reading' ? b.pct + '% read' : STATUS_LABEL[b.status]) + '</span>' +
      '<button type="button" class="edit" data-edit="' + b.id + '" aria-label="Edit ' + esc(b.title) + '">Edit</button></div></li>';
  }

  $app.addEventListener('click', function (e) {
    var t = e.target.closest('[data-edit]');
    if (t) editBook(t.dataset.edit);
  });

  // ---------- edit dialog ----------
  function editBook(id) {
    var b = books.filter(function (x) { return x.id === id; })[0];
    if (!b) return;
    var d = document.getElementById('dlg');
    d.innerHTML = '<form method="dialog" class="form"><h2>Edit book</h2>' +
      '<label>Title<input name="title" required value="' + esc(b.title) + '"></label>' +
      '<label>Author<input name="author" value="' + esc(b.author) + '"></label>' +
      '<label>Status<select name="status">' + L.STATUSES.map(function (s) {
        return '<option value="' + s + '"' + (b.status === s ? ' selected' : '') + '>' + STATUS_LABEL[s] + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row"><button type="button" class="btn danger" id="del">Delete</button><span></span>' +
      '<button value="cancel" class="btn">Cancel</button><button value="ok" class="btn primary">Save</button></div></form>';
    d.querySelector('#del').onclick = function () {
      if (!confirm('Delete "' + b.title + '" from this device? This cannot be undone.')) return;
      db.del(b.id).then(function () {
        books = books.filter(function (x) { return x.id !== b.id; });
        d.close(); renderLibrary(); toast('Book deleted');
      });
    };
    d.onclose = function () {
      if (d.returnValue !== 'ok') return;
      var f = d.querySelector('form').elements;
      b.title = f.namedItem('title').value.trim() || b.title;
      b.author = f.namedItem('author').value.trim();
      if (f.namedItem('status').value !== b.status) L.setStatus(b, f.namedItem('status').value, Date.now());
      save(b); renderLibrary();
    };
    d.returnValue = '';
    d.showModal();
  }

  // ---------- reader ----------
  var THEME_LABEL = { paper: 'Paper', sepia: 'Sepia', night: 'Night' };
  var EPUB_THEMES = {
    paper: { body: { background: '#fbf7ee', color: '#2b2118' } },
    sepia: { body: { background: '#f1e4cc', color: '#3a2a14' } },
    night: { body: { background: '#17140f', color: '#d9cdbb' }, a: { color: '#e8b46a' } }
  };

  function openReader(id) {
    var b = books.filter(function (x) { return x.id === id; })[0];
    if (!b) { location.hash = '#/'; return; }
    closeReader();
    document.title = b.title + ' - Nook';
    L.onOpen(b, Date.now()); save(b);
    $app.innerHTML = '<div class="reader" data-theme="' + settings.theme + '">' +
      '<div class="rbar"><a href="#/" class="btn ghost" aria-label="Back to shelf">&larr; Shelf</a><b class="rt">' + esc(b.title) + '</b>' +
      (b.type === 'epub' ? '<button type="button" class="btn ghost" id="toc">Contents</button>' : '') +
      '<button type="button" class="btn ghost" id="fs-" aria-label="Smaller text">A&minus;</button>' +
      '<button type="button" class="btn ghost" id="fs+" aria-label="Bigger text">A+</button>' +
      '<button type="button" class="btn ghost" id="th">' + THEME_LABEL[settings.theme] + '</button>' +
      '<button type="button" class="btn ghost" id="fin"' + (b.status === 'finished' ? ' aria-pressed="true"' : '') + '>' + (b.status === 'finished' ? 'Finished' : 'Mark finished') + '</button></div>' +
      '<div class="page" id="page"><p class="loading">Opening...</p></div>' +
      '<div class="rfoot"><button type="button" class="btn" id="prev" aria-label="Previous page">&lsaquo; Prev</button>' +
      '<span id="pct" aria-live="polite">' + b.pct + '%</span><button type="button" class="btn" id="next" aria-label="Next page">Next &rsaquo;</button></div></div>';

    var r = reader = { book: b, next: function () {}, prev: function () {}, restyle: function () {}, destroy: function () {} };
    var root = $app.querySelector('.reader'), $pct = document.getElementById('pct');
    r.progress = function (pos, pct) { L.setProgress(b, pos, pct); $pct.textContent = b.pct + '%'; save(b); };
    document.getElementById('prev').onclick = function () { r.prev(); };
    document.getElementById('next').onclick = function () { r.next(); };
    document.getElementById('fs-').onclick = function () { settings.font = L.stepFont(settings.font, -1); saveSettings(); r.restyle(); };
    document.getElementById('fs+').onclick = function () { settings.font = L.stepFont(settings.font, 1); saveSettings(); r.restyle(); };
    document.getElementById('th').onclick = function () {
      settings.theme = L.nextTheme(settings.theme); saveSettings();
      root.dataset.theme = settings.theme; this.textContent = THEME_LABEL[settings.theme]; r.restyle();
    };
    document.getElementById('fin').onclick = function () {
      var done = b.status !== 'finished';
      L.setStatus(b, done ? 'finished' : 'reading', Date.now()); save(b);
      this.textContent = done ? 'Finished' : 'Mark finished'; this.setAttribute('aria-pressed', done);
      if (done) toast('Nice! "' + b.title + '" is on your Finished shelf.');
    };

    db.file(b.id).then(function (rec) {
      if (!rec) throw new Error('missing');
      return rec.blob.arrayBuffer();
    }).then(function (buf) {
      if (reader !== r) return;
      return b.type === 'epub' ? epubReader(r, buf) : pdfReader(r, buf);
    }).catch(function () {
      document.getElementById('page').innerHTML = '<p class="loading">Could not open this book. Try deleting it and adding the file again.</p>';
    });
  }

  function epubReader(r, buf) {
    var b = r.book, el = document.getElementById('page');
    el.innerHTML = '';
    var book = window.ePub(buf);
    var rend = book.renderTo(el, { width: '100%', height: '100%', flow: 'paginated', spread: 'none', allowScriptedContent: false });
    Object.keys(EPUB_THEMES).forEach(function (k) { rend.themes.register(k, EPUB_THEMES[k]); });
    r.restyle = function () { rend.themes.select(settings.theme); rend.themes.fontSize(settings.font + 'px'); };
    r.restyle();
    r.next = function () { rend.next(); };
    r.prev = function () { rend.prev(); };
    rend.on('keyup', onKey);
    rend.on('relocated', function (loc) {
      var cfi = loc.start.cfi, pct = book.locations.length() ? book.locations.percentageFromCfi(cfi) * 100 : b.pct;
      r.progress(cfi, pct);
    });
    // Page positions for the % counter; worked out once per book, then saved.
    book.ready.then(function () {
      if (b.locs) { book.locations.load(b.locs); return; }
      return book.locations.generate(1600).then(function () { b.locs = book.locations.save(); save(b); });
    }).catch(function () {});
    document.getElementById('toc').onclick = function () { showToc(book.navigation ? book.navigation.toc : [], function (href) { rend.display(href); }); };
    var onResize = debounce(function () { rend.resize(); }, 200);
    addEventListener('resize', onResize);
    r.destroy = function () { removeEventListener('resize', onResize); book.destroy(); };
    return rend.display(b.pos || undefined).catch(function () { return rend.display(); });
  }

  function pdfReader(r, buf) {
    var b = r.book, el = document.getElementById('page'), load, doc, n = Number(b.pos) || 1, task;
    el.innerHTML = '<canvas id="pdf" aria-label="Page"></canvas>';
    var c = document.getElementById('pdf');
    function draw() {
      return doc.getPage(n).then(function (page) {
        if (task) task.cancel();
        var vp = page.getViewport({ scale: 1 }), box = el.getBoundingClientRect();
        // Fit the page width (capped so it stays readable on wide screens); tall pages scroll.
        var fit = (Math.min(box.width - 16, 900) / vp.width) * (settings.font / 18);
        var dpr = window.devicePixelRatio || 1, v = page.getViewport({ scale: fit * dpr });
        c.width = v.width; c.height = v.height;
        c.style.width = (v.width / dpr) + 'px'; c.style.height = (v.height / dpr) + 'px';
        task = page.render({ canvasContext: c.getContext('2d'), canvas: c, viewport: v });
        return task.promise.catch(function () {});
      });
    }
    function go(to) {
      if (to < 1 || to > doc.numPages) return;
      n = to; draw(); r.progress(n, (n / doc.numPages) * 100);
      el.scrollTop = 0;
    }
    r.next = function () { go(n + 1); };
    r.prev = function () { go(n - 1); };
    r.restyle = function () { if (doc) draw(); };
    var onResize = debounce(function () { if (doc) draw(); }, 200);
    addEventListener('resize', onResize);
    r.destroy = function () { removeEventListener('resize', onResize); if (load) load.destroy(); };
    return pdfjs().then(function (pdf) {
      load = openPdf(pdf, buf);
      return load.promise;
    }).then(function (d) {
      if (reader !== r) return;
      doc = d; go(Math.min(n, doc.numPages));
    });
  }

  function showToc(toc, onPick) {
    var d = document.getElementById('dlg'), flat = [];
    (function walk(items, depth) {
      (items || []).forEach(function (t) { flat.push({ label: t.label, href: t.href, depth: depth }); walk(t.subitems, depth + 1); });
    })(toc, 0);
    d.innerHTML = '<form method="dialog" class="form"><h2>Contents</h2>' + (flat.length ? '<ol class="toc">' + flat.map(function (t, i) {
      return '<li style="--d:' + t.depth + '"><button value="' + i + '">' + esc((t.label || '').trim() || 'Untitled') + '</button></li>';
    }).join('') + '</ol>' : '<p>This book has no contents list.</p>') + '<div class="row"><span></span><button value="cancel" class="btn">Close</button></div></form>';
    d.onclose = function () { var t = flat[d.returnValue]; if (t) onPick(t.href); };
    d.returnValue = '';
    d.showModal();
  }

  function closeReader() { if (reader) { try { reader.destroy(); } catch (e) {} reader = null; } }

  function onKey(e) {
    if (!reader || document.getElementById('dlg').open) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') reader.next();
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') reader.prev();
  }
  document.addEventListener('keyup', onKey);

  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }

  // ---------- drag and drop anywhere on the shelf ----------
  document.addEventListener('dragover', function (e) { if (!reader) { e.preventDefault(); document.body.classList.add('drop'); } });
  document.addEventListener('dragleave', function (e) { if (!e.relatedTarget) document.body.classList.remove('drop'); });
  document.addEventListener('drop', function (e) {
    document.body.classList.remove('drop');
    if (reader) return;
    e.preventDefault(); addFiles(e.dataTransfer.files);
  });

  // ---------- routing ----------
  function route() {
    var m = /^#\/read\/(.+)$/.exec(location.hash);
    if (m) openReader(m[1]);
    else { closeReader(); renderLibrary(); }
  }
  addEventListener('hashchange', route);

  db.all().then(function (list) { books = list || []; route(); }, function () {
    $app.innerHTML = '<p class="none">Nook needs browser storage (IndexedDB). It may be blocked in private browsing.</p>';
  });
})();
