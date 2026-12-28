import { json, ensureSchema } from './_lib.js';
export async function onRequestGet({ env }) {
  if (!env.DB) return json({ ok: false, error: 'Database not connected yet' }, 503);
  await ensureSchema(env.DB);
  const row = await env.DB.prepare("SELECT v FROM meta WHERE k='keyhash'").first();
  return json({ ok: true, claimed: !!row });
}
