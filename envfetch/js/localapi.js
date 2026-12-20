// Browser-only replacement for server.py: same /api shape, data kept in this browser's localStorage.
// Nothing is ever sent to a server. Use Backup/Restore in the sidebar to move data between devices.
const KEY = 'envfetch.data.v1';
const NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { projects: {} }; } catch { return { projects: {} }; } };
const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));
const rev = () => String(Date.now()) + Math.random().toString(36).slice(2, 6);
const fail = (status, message) => Object.assign(new Error(message), { status });
const clone = (v) => JSON.parse(JSON.stringify(v));

function template(name, description, workspace) {
  const doc = { project: { description: description || `${name} project`, workspace, commands: {}, notes: [], links: [], tasks: [] } };
  if (workspace === 'office') Object.assign(doc, { local: { urls: {} }, dev: { db: {}, urls: {} }, prod: { db: {}, urls: {} } });
  return doc;
}
const checkName = (n) => { if (!NAME_RE.test(n)) throw fail(400, "Use letters, numbers, '-' or '_' (max 64 chars)"); };

export async function localApi(path, { method = 'GET', body } = {}) {
  const db = load();
  const P = db.projects;
  if (path === '/meta') return { version: 'web', data_dir: 'this browser (private to you)', today: new Date().toLocaleDateString('en-CA') };
  if (path === '/all') {
    const projects = {};
    for (const [n, p] of Object.entries(P)) projects[n] = { doc: clone(p.doc), rev: p.rev };
    return { projects, errors: {} };
  }
  if (path === '/projects' && method === 'POST') {
    const name = String(body.name || '').trim().toLowerCase();
    checkName(name);
    const workspace = body.workspace === 'personal' ? 'personal' : 'office';
    if (P[name]) throw fail(409, 'A project with that name already exists');
    const doc = template(name, String(body.description || '').trim(), workspace);
    P[name] = { doc, rev: rev() }; save(db);
    return { name, doc: clone(doc), rev: P[name].rev };
  }
  if (path === '/clickup/config') return { configured: false };
  if (path === '/clickup/push') throw fail(501, 'ClickUp needs the desktop version');
  const m = path.match(/^\/projects\/([a-z0-9][a-z0-9_-]*)(\/rename|\/import-legacy)?$/);
  if (!m) throw fail(404, 'Unknown endpoint');
  const [, name, sub = ''] = m;
  if (!P[name]) throw fail(404, 'Project not found');
  if (method === 'PUT' && !sub) {
    if (String(body.rev) !== P[name].rev) throw fail(409, 'Changed in another tab');
    P[name] = { doc: body.doc, rev: rev() }; save(db);
    return { rev: P[name].rev };
  }
  if (method === 'DELETE' && !sub) { delete P[name]; save(db); return { deleted: name }; }
  if (method === 'POST' && sub === '/rename') {
    const nn = String(body.name || '').trim().toLowerCase();
    checkName(nn);
    if (P[nn]) throw fail(409, 'A project with that name already exists');
    P[nn] = { doc: P[name].doc, rev: rev() }; delete P[name]; save(db);
    return { name: nn, doc: clone(P[nn].doc), rev: P[nn].rev };
  }
  if (method === 'POST' && sub === '/import-legacy') return { imported: 0, doc: clone(P[name].doc), rev: P[name].rev };
  throw fail(405, 'Method not allowed');
}

export function exportBackup() {
  const blob = new Blob([JSON.stringify({ app: 'envfetch', version: 1, exported: new Date().toISOString(), data: load() }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `envfetch-backup-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.appendChild(a); a.click(); a.remove();
}

export function importBackup(file) {
  return file.text().then((text) => {
    const j = JSON.parse(text);
    if (j.app !== 'envfetch' || !j.data || typeof j.data.projects !== 'object') throw new Error('Not an EnvFetch backup file');
    save(j.data);
  });
}
