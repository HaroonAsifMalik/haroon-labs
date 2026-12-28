import { json, ensureSchema, auth } from '../_lib.js';
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'Database not connected yet' }, 503);
  await ensureSchema(env.DB);
  const a = await auth(env.DB, request); if (!a.ok) return json({ error: a.error }, a.status);
  const b = await request.json().catch(() => ({}));
  const sub = b.sub;
  if (b.remove && typeof b.endpoint === 'string') {
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint=?').bind(b.endpoint).run();
    await env.DB.prepare('DELETE FROM reminders WHERE endpoint=?').bind(b.endpoint).run();
    return json({ ok: true });
  }
  if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 1000) return json({ error: 'Bad subscription' }, 400);
  await env.DB.prepare('INSERT INTO push_subs (endpoint, sub, app, created) VALUES (?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET sub=excluded.sub, app=excluded.app').bind(sub.endpoint, JSON.stringify(sub), String(b.app || ''), Date.now()).run();
  return json({ ok: true });
}
