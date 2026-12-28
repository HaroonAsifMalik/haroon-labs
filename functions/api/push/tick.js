import { json, ensureSchema } from '../_lib.js';
import { tick } from '../_push.js';
async function run({ env }) {
  if (!env.DB) return json({ error: 'Database not connected yet' }, 503);
  await ensureSchema(env.DB);
  return json(await tick(env.DB));
}
export const onRequestGet = run, onRequestPost = run;
