import { json, ensureSchema, auth, sync } from './_lib.js';
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'Database not connected yet' }, 503);
  await ensureSchema(env.DB);
  const a = await auth(env.DB, request);
  if (!a.ok) return json({ error: a.error }, a.status);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad JSON' }, 400); }
  const r = await sync(env.DB, body);
  if (r.error) return json({ error: r.error }, r.status);
  return json({ applied: r.applied, conflicts: r.conflicts, remote: r.remote, seq: r.seq });
}
