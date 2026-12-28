import { json, ensureSchema } from '../_lib.js';
import { peek } from '../_push.js';
export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ items: [] });
  await ensureSchema(env.DB);
  const e = new URL(request.url).searchParams.get('e') || '';
  if (!/^[0-9a-f]{24}$/.test(e)) return json({ items: [] });
  return json({ items: await peek(env.DB, e) });
}
