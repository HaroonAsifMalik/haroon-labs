'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../envfetch/js/logic.js');

const FILE = {
  project: { description: 'x', workspace: 'office', commands: {}, notes: [], links: [], tasks: [{ id: 't', title: 'old task' }] },
  local: { urls: {} },
  dev: { db: { DB_HOST: 'localhost', DB_PORT: 5432 }, urls: { API: 'https://dev.example.com' } },
  prod: { db: { DATABASE_URL: 'postgres://u:p@h/db' }, urls: {} }
};

test('project file -> envs only, tasks and notes dropped, numbers become strings', () => {
  const p = L.projectFromFile(FILE);
  assert.deepEqual(Object.keys(p.envs), ['local', 'dev', 'prod']);
  assert.equal(p.envs.dev.db.DB_PORT, '5432');
  assert.equal(p.tasks, undefined);
});

test('import: name comes from the file name, _tasks.json is skipped', () => {
  assert.deepEqual(Object.keys(L.parseImport(JSON.stringify(FILE), 'Zameen.json')), ['zameen']);
  assert.deepEqual(L.parseImport(JSON.stringify(Object.assign({}, FILE)), '_tasks.json'), {});
  assert.throws(() => L.parseImport('{"tasks":[]}', 'x.json'));
});

test('import: old EnvFetch backup and old browser data', () => {
  const backup = { app: 'envfetch', version: 1, data: { projects: { 'olx-pk': { doc: FILE, rev: '1' } } } };
  const got = L.parseImport(JSON.stringify(backup));
  assert.equal(got['olx-pk'].envs.prod.db.DATABASE_URL, 'postgres://u:p@h/db');
  assert.deepEqual(Object.keys(L.parseImport(JSON.stringify(backup.data))), ['olx-pk']);
});

test('merge: adds projects and keys, imported values win, nothing deleted', () => {
  const v = L.newVault();
  v.projects.zameen = { envs: { dev: { db: { DB_HOST: 'old', KEEP: '1' } } } };
  const r = L.mergeProjects(v, { zameen: L.projectFromFile(FILE), metapulse: { envs: { dev: { db: { A: '1' } } } } });
  assert.equal(r.projects, 1);
  assert.equal(v.projects.zameen.envs.dev.db.DB_HOST, 'localhost');
  assert.equal(v.projects.zameen.envs.dev.db.KEEP, '1');
  assert.ok(v.projects.metapulse);
});

test('sensitive values are detected by key or by credentials in a URL', () => {
  assert.equal(L.isSensitive('DB_PASSWORD', 'x'), true);
  assert.equal(L.isSensitive('DATABASE_URL', 'x'), true);
  assert.equal(L.isSensitive('API', 'https://u:secret@host'), true);
  assert.equal(L.isSensitive('API', 'https://dev.example.com'), false);
  assert.equal(L.isSensitive('DB_HOST', 'localhost'), false);
});

test('.env parse and format round-trip', () => {
  const parsed = L.parseDotenv('# c\nexport A=1\nB="two words"\nC=\'x y\'\nD=3 # trailing\nnot a line\n');
  assert.deepEqual(parsed, { A: '1', B: 'two words', C: 'x y', D: '3' });
  const text = L.toDotenv({ db: { A: '1', B: 'has space', Q: 'say "hi"' } });
  assert.deepEqual(L.parseDotenv(text), { A: '1', B: 'has space', Q: 'say "hi"' });
});

test('search matches project, env, group or key', () => {
  const v = L.newVault();
  L.mergeProjects(v, { zameen: L.projectFromFile(FILE) });
  assert.deepEqual(L.search(v, 'database').map(h => h.env + '/' + h.key), ['prod/DATABASE_URL']);
  assert.equal(L.search(v, 'zameen dev').length, 3);
  assert.equal(L.search(v, 'prod nothing').length, 0);
  assert.equal(L.search(v, 'urls').length, 1);
  assert.equal(L.search(v, '').length, 0);
});

test('vault: seal and open with the right password, reject the wrong one', async () => {
  const k = await L.createKey('correct horse', 1000);
  const v = L.newVault(); L.mergeProjects(v, { zameen: L.projectFromFile(FILE) });
  const box = await L.seal(k, v);
  assert.equal(JSON.stringify(box).includes('postgres'), false);
  const opened = await L.open(box, 'correct horse');
  assert.equal(opened.vault.projects.zameen.envs.prod.db.DATABASE_URL, 'postgres://u:p@h/db');
  await assert.rejects(L.open(box, 'wrong'), /wrongPassword/);
  await assert.rejects(L.open({ app: 'spend' }, 'x'), /notVault/);
  // Re-sealing with the opened key keeps the same salt, so the same password still works.
  const box2 = await L.seal(opened.k, opened.vault);
  assert.equal(box2.salt, box.salt);
  assert.notEqual(box2.iv, box.iv);
  assert.ok((await L.open(box2, 'correct horse')).vault.projects.zameen);
});

test('tasks: buckets and order', () => {
  const T = '2026-12-24';
  const t = (id, due, done) => Object.assign(L.newTask(id, id, 'office', due, '', 0), { done: !!done });
  const list = [t('later', '2027-02-01'), t('none', ''), t('today', T), t('done', T, true), t('over', '2026-12-01'), t('soon', '2026-12-31')];
  assert.deepEqual(L.sortTasks(list, T).map(x => x.id), ['over', 'today', 'soon', 'later', 'none', 'done']);
  assert.equal(L.bucket(t('x', '2027-01-01'), T), 'later');
  assert.deepEqual(L.digest(list, T).map(x => x.id), ['over', 'today']);
});

test('reminders fire once per reminder time', () => {
  const a = L.newTask('a', 'call bank', 'personal', '', '2026-12-24T09:00', 0);
  const b = L.newTask('b', 'later', 'office', '', '2026-12-24T18:00', 0);
  assert.deepEqual(L.dueReminders([a, b], '2026-12-24T09:30').map(x => x.id), ['a']);
  a.notified = a.remind;
  assert.deepEqual(L.dueReminders([a, b], '2026-12-24T09:31'), []);
  assert.equal(L.localStamp(new Date(2026, 0, 5, 7, 3)), '2026-01-05T07:03');
});

test('task sanitize drops junk', () => {
  const s = L.sanitizeTasks([{ title: ' ' }, { title: 'ok', list: 'nope', due: 'x', remind: '2026-12-24T09:00:00' }]);
  assert.equal(s.length, 1);
  assert.equal(s[0].list, 'office');
  assert.equal(s[0].due, '');
  assert.equal(s[0].remind, '2026-12-24T09:00');
});
