// Shared helpers for the Haroon Labs API (Cloudflare Pages Functions + D1).
export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

let ready;
export function ensureSchema(db) {
  ready ||= db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS records (app TEXT NOT NULL, id TEXT NOT NULL, data TEXT, rev INTEGER NOT NULL, seq INTEGER NOT NULL, updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (app, id))'),
    db.prepare('CREATE INDEX IF NOT EXISTS records_seq ON records (app, seq)'),
    db.prepare('CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, sub TEXT NOT NULL, app TEXT NOT NULL, created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS reminders (id TEXT NOT NULL, endpoint TEXT NOT NULL, app TEXT NOT NULL, fire_at INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT \'\', url TEXT NOT NULL DEFAULT \'\', sent INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (endpoint, id))'),
    db.prepare('CREATE INDEX IF NOT EXISTS reminders_due ON reminders (sent, fire_at)'),
  ]).catch((e) => { ready = null; throw e; });
  return ready;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Single-owner auth. The first valid-looking key claims the lab (hash stored); after that only that key works.
export async function auth(db, request) {
  const m = /^Bearer (.{24,200})$/.exec(request.headers.get('authorization') || '');
  if (!m) return { ok: false, status: 401, error: 'Sync key missing' };
  const hash = await sha256(m[1]);
  const row = await db.prepare("SELECT v FROM meta WHERE k='keyhash'").first();
  if (!row) {
    await db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('keyhash', ?)").bind(hash).run();
    const again = await db.prepare("SELECT v FROM meta WHERE k='keyhash'").first();
    return again && safeEqual(again.v, hash) ? { ok: true, claimed: true } : { ok: false, status: 403, error: 'Wrong sync key' };
  }
  return safeEqual(row.v, hash) ? { ok: true } : { ok: false, status: 403, error: 'Wrong sync key' };
}

const APPS = new Set(['qada', 'envfetch', 'spend', 'habits']);
const MAX_DATA = 900_000;

// body: { app, since, changes: [{ id, data, base, deleted }] }
export async function sync(db, body) {
  const app = String(body.app || '');
  if (!APPS.has(app)) return { status: 400, error: 'Unknown app' };
  const since = Math.max(0, Number(body.since) || 0);
  const changes = Array.isArray(body.changes) ? body.changes.slice(0, 50) : [];
  const applied = [], conflicts = [];
  let seq = Number((await db.prepare("SELECT v FROM meta WHERE k='seq'").first())?.v || 0);

  for (const c of changes) {
    const id = String(c.id || '');
    if (!/^[A-Za-z0-9._:-]{1,80}$/.test(id)) return { status: 400, error: 'Bad record id' };
    const data = c.deleted ? null : (typeof c.data === 'string' ? c.data : JSON.stringify(c.data));
    if (data && data.length > MAX_DATA) return { status: 413, error: 'Record too large' };
    const cur = await db.prepare('SELECT data, rev, seq, updated, deleted FROM records WHERE app=? AND id=?').bind(app, id).first();
    const base = Number(c.base) || 0;
    if (cur && cur.rev !== base) { conflicts.push({ id, data: cur.data, rev: cur.rev, seq: cur.seq, updated: cur.updated, deleted: !!cur.deleted }); continue; }
    seq += 1;
    const rev = (cur ? cur.rev : 0) + 1, now = Date.now();
    await db.prepare('INSERT INTO records (app,id,data,rev,seq,updated,deleted) VALUES (?,?,?,?,?,?,?) ON CONFLICT(app,id) DO UPDATE SET data=excluded.data, rev=excluded.rev, seq=excluded.seq, updated=excluded.updated, deleted=excluded.deleted')
      .bind(app, id, data, rev, seq, now, c.deleted ? 1 : 0).run();
    applied.push({ id, rev, seq, updated: now });
  }
  await db.prepare("INSERT INTO meta (k,v) VALUES ('seq',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(String(seq)).run();

  const conflictIds = new Set(conflicts.map((c) => c.id));
  const appliedIds = new Set(applied.map((a) => a.id));
  const { results } = await db.prepare('SELECT id, data, rev, seq, updated, deleted FROM records WHERE app=? AND seq>? ORDER BY seq').bind(app, since).all();
  const remote = results.filter((r) => !appliedIds.has(r.id) && !conflictIds.has(r.id)).map((r) => ({ id: r.id, data: r.data, rev: r.rev, seq: r.seq, updated: r.updated, deleted: !!r.deleted }));
  return { status: 200, applied, conflicts, remote, seq };
}
