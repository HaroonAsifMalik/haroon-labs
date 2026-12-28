// Web Push without payload encryption: the push carries no data, the service worker asks /api/push/peek for the text.
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const enc = new TextEncoder();

export async function endpointId(endpoint) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(endpoint));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getVapid(db) {
  const row = await db.prepare("SELECT v FROM meta WHERE k='vapid'").first();
  if (row) return JSON.parse(row.v);
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const v = { pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), priv: await crypto.subtle.exportKey('jwk', kp.privateKey) };
  await db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('vapid', ?)").bind(JSON.stringify(v)).run();
  return JSON.parse((await db.prepare("SELECT v FROM meta WHERE k='vapid'").first()).v);
}

async function jwt(vapid, audience) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:haroon-labs@users.noreply.github.com' })));
  const key = await crypto.subtle.importKey('jwk', vapid.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body));
  return head + '.' + body + '.' + b64u(sig);
}

export async function sendPush(vapid, endpoint, fetchFn = fetch) {
  const aud = new URL(endpoint).origin;
  const res = await fetchFn(endpoint, { method: 'POST', headers: { authorization: 'vapid t=' + (await jwt(vapid, aud)) + ', k=' + vapid.pub, ttl: '3600', urgency: 'high', 'content-length': '0' } });
  return res.status;
}

// Sends every reminder that is due. Safe to call often and by anyone: it only does what was scheduled anyway.
export async function tick(db, fetchFn = fetch, now = Date.now()) {
  const last = Number((await db.prepare("SELECT v FROM meta WHERE k='lasttick'").first())?.v || 0);
  if (now - last < 20000) return { skipped: true };
  await db.prepare("INSERT INTO meta (k,v) VALUES ('lasttick',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(String(now)).run();
  const { results } = await db.prepare('SELECT id, endpoint FROM reminders WHERE sent=0 AND fire_at<=? ORDER BY fire_at LIMIT 40').bind(now).all();
  const vapid = results.length ? await getVapid(db) : null;
  let sent = 0, gone = 0; const statuses = [];
  const done = new Set();
  for (const r of results) {
    await db.prepare('UPDATE reminders SET sent=? WHERE endpoint=? AND id=?').bind(now, r.endpoint, r.id).run();
    // one wake-up per endpoint per tick is enough: the service worker shows every pending reminder
    if (done.has(r.endpoint)) continue;
    done.add(r.endpoint);
    let st = 0;
    try { st = await sendPush(vapid, r.endpoint, fetchFn); } catch (e) { st = 0; }
    statuses.push(st);
    if (st === 404 || st === 410) {
      await db.prepare('DELETE FROM push_subs WHERE endpoint=?').bind(r.endpoint).run();
      await db.prepare('DELETE FROM reminders WHERE endpoint=?').bind(r.endpoint).run();
      gone++;
    } else if (st >= 200 && st < 300) sent++;
  }
  await db.prepare('DELETE FROM reminders WHERE sent>0 AND sent<?').bind(now - 2 * 86400000).run();
  return { due: results.length, sent, gone, statuses };
}

// What the service worker should show for the endpoint: reminders sent in the last 10 minutes and not yet shown.
export async function peek(db, eid, now = Date.now()) {
  const { results } = await db.prepare('SELECT r.id, r.endpoint, r.title, r.body, r.url, r.sent FROM reminders r WHERE r.sent>? ORDER BY r.sent DESC LIMIT 12').bind(now - 600000).all();
  const out = [];
  for (const r of results) if ((await endpointId(r.endpoint)) === eid) out.push({ id: r.id, title: r.title, body: r.body, url: r.url });
  return out;
}
