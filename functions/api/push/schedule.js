import { json, ensureSchema, auth } from '../_lib.js';
// Replaces this device's not-yet-sent reminders with a fresh list.
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'Database not connected yet' }, 503);
  await ensureSchema(env.DB);
  const a = await auth(env.DB, request); if (!a.ok) return json({ error: a.error }, a.status);
  const b = await request.json().catch(() => ({}));
  const endpoint = String(b.endpoint || '');
  const known = await env.DB.prepare('SELECT endpoint FROM push_subs WHERE endpoint=?').bind(endpoint).first();
  if (!known) return json({ error: 'Not subscribed' }, 404);
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 150);
  const now = Date.now(), app = String(b.app || '').slice(0, 20);
  const st = [env.DB.prepare('DELETE FROM reminders WHERE endpoint=? AND sent=0').bind(endpoint)];
  let n = 0;
  for (const it of items) {
    const at = Number(it.at);
    if (!it.id || !Number.isFinite(at) || at < now - 120000 || at > now + 8 * 86400000) continue;
    st.push(env.DB.prepare('INSERT OR IGNORE INTO reminders (id, endpoint, app, fire_at, title, body, url) VALUES (?,?,?,?,?,?,?)')
      .bind(String(it.id).slice(0, 80), endpoint, app, Math.floor(at), String(it.title || 'Reminder').slice(0, 120), String(it.body || '').slice(0, 240), String(it.url || '').slice(0, 200)));
    n++;
  }
  await env.DB.batch(st);
  return json({ ok: true, scheduled: n });
}
