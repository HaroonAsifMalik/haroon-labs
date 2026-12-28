import { json, ensureSchema } from '../_lib.js';
import { getVapid } from '../_push.js';
export async function onRequestGet({ env }) {
  if (!env.DB) return json({ error: 'Database not connected yet' }, 503);
  await ensureSchema(env.DB);
  return json({ publicKey: (await getVapid(env.DB)).pub });
}
