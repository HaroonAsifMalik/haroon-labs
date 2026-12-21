/* Haroon Labs switcher: a slim bar shown on every app so you never have to go back to pick another. */
(function () {
  var APPS = [
    { id: 'qada', name: 'Qada', href: '/qada/', color: '#f0b95a' },
    { id: 'envfetch', name: 'EnvFetch', href: '/envfetch/', color: '#ff8a4c' }
  ];
  var here = location.pathname.indexOf('/qada/') === 0 ? 'qada' : location.pathname.indexOf('/envfetch/') === 0 ? 'envfetch' : '';
  var css = document.createElement('style');
  css.textContent =
    ':root{--labbar:40px}html{scroll-padding-top:var(--labbar)}body{padding-top:var(--labbar)!important}' +
    '.app{height:calc(100vh - var(--labbar))!important;height:calc(100dvh - var(--labbar))!important}' +
    '@media(max-width:860px){.app{height:auto!important;min-height:calc(100vh - var(--labbar))!important}}' +
    '#labbar{position:fixed;top:0;left:0;right:0;height:var(--labbar);z-index:2147483000;display:flex;align-items:center;gap:6px;padding:0 10px;' +
    'background:#0b0f33;color:#dfe4ff;font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;border-bottom:1px solid rgba(255,255,255,.08);' +
    'overflow-x:auto;scrollbar-width:none;direction:ltr}#labbar::-webkit-scrollbar{display:none}' +
    '#labbar a{flex:none;display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 13px 0 10px;border-radius:999px;color:#c9d0ff;text-decoration:none;white-space:nowrap;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);transition:transform .15s,background .15s}' +
    '#labbar a:hover{background:rgba(255,255,255,.14);transform:translateY(-1px)}#labbar a:active{transform:scale(.96)}#labbar a:focus-visible{outline:2px solid #f0b95a;outline-offset:2px}' +
    '#labbar a.home{font-weight:800;color:#fff;margin-inline-end:6px;padding:0 12px 0 8px;background:transparent;border-color:transparent}#labbar a.home b{display:grid;place-content:center;width:24px;height:24px;border-radius:8px;background:linear-gradient(135deg,#f0b95a,#ff6f8f);color:#1c1503;font-size:13px}' +
    '#labbar i{width:9px;height:9px;border-radius:50%;background:var(--c);box-shadow:0 0 8px var(--c)}' +
    '#labbar a[aria-current=page]{color:#10132e;border-color:transparent;font-weight:800;background:linear-gradient(135deg,var(--c),#fff 190%);box-shadow:0 6px 16px -6px var(--c)}#labbar a[aria-current=page] i{background:#10132e;box-shadow:none}';
  document.head.appendChild(css);
  var bar = document.createElement('nav');
  bar.id = 'labbar';
  bar.setAttribute('aria-label', 'Haroon Labs apps');
  var html = '<a class="home" href="/"><b>&#9879;</b> Haroon Labs</a>';
  APPS.forEach(function (a) {
    html += '<a href="' + a.href + '"' + (a.id === here ? ' aria-current="page"' : '') + ' style="--c:' + a.color + '"><i></i>' + a.name + '</a>';
  });
  bar.innerHTML = html;
  document.body.insertBefore(bar, document.body.firstChild);
})();
