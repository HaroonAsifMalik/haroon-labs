/* Haroon Labs launcher: one tap opens a sheet of big app tiles, on every app. */
(function () {
  var APPS = [
    { id: 'qada', name: 'Qada Salah', sub: 'Prayer tracker', href: '/qada/', c1: '#f6c978', c2: '#f0a64a',
      svg: '<path d="M44 8a26 26 0 1 0 12 40A22 22 0 0 1 44 8z" fill="currentColor"/>', vb: '0 0 64 64' },
    { id: 'envfetch', name: 'EnvFetch', sub: 'Projects and env vars', href: '/envfetch/', c1: '#ff9d6c', c2: '#ff6f6f',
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
  sheet.innerHTML = '<h2>Switch app</h2><div class="grid">' + tiles + '</div><a class="hub" href="/">Back to the lab</a>';
  wrap.appendChild(bar); wrap.appendChild(scrim); wrap.appendChild(sheet);
  document.body.insertBefore(wrap, document.body.firstChild);

  var btn = document.getElementById('lb-btn');
  function set(open) { bar.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); if (open) sheet.querySelector('a').focus(); }
  btn.addEventListener('click', function () { set(!bar.classList.contains('open')); });
  scrim.addEventListener('click', function () { set(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && bar.classList.contains('open')) { set(false); btn.focus(); } });
})();
