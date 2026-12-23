'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../nook/js/logic.js');

test('file type and title come from the file name', () => {
  assert.equal(L.fileType('Book.EPUB'), 'epub');
  assert.equal(L.fileType('notes.pdf'), 'pdf');
  assert.equal(L.fileType('cover.jpg'), null);
  assert.equal(L.titleFromFile('the_great-gatsby.epub'), 'The great gatsby');
  assert.equal(L.titleFromFile('.pdf'), 'Untitled');
});

test('opening a new book starts reading it', () => {
  const b = L.newBook('a', 'x.epub', 1);
  assert.equal(b.status, 'want');
  L.onOpen(b, 5);
  assert.equal(b.status, 'reading');
  assert.equal(b.openedAt, 5);
  L.setStatus(b, 'finished', 9);
  L.onOpen(b, 10);
  assert.equal(b.status, 'finished');
});

test('status changes: want resets progress, unknown status is ignored', () => {
  const b = L.setProgress(L.newBook('a', 'x.pdf', 1), 12, 40.4);
  assert.equal(b.pct, 40);
  L.setStatus(b, 'nope', 2);
  assert.equal(b.pct, 40);
  L.setStatus(b, 'want', 3);
  assert.equal(b.pct, 0);
  assert.equal(b.pos, null);
});

test('progress is clamped to 0..100', () => {
  const b = L.newBook('a', 'x.pdf', 1);
  assert.equal(L.setProgress(b, 1, 140).pct, 100);
  assert.equal(L.setProgress(b, 1, -3).pct, 0);
  assert.equal(L.setProgress(b, 1, 'x').pct, 0);
});

test('filter, search, sort and counts', () => {
  const a = Object.assign(L.newBook('a', 'alpha.epub', 1), { author: 'Ann', status: 'reading', openedAt: 10 });
  const b = Object.assign(L.newBook('b', 'beta.epub', 2), { status: 'finished' });
  const c = L.newBook('c', 'gamma.pdf', 3);
  const all = [c, b, a];
  assert.deepEqual(L.filterBooks(all, 'all').map(x => x.id), ['a', 'c', 'b']);
  assert.deepEqual(L.filterBooks(all, 'finished').map(x => x.id), ['b']);
  assert.deepEqual(L.filterBooks(all, 'all', 'ann').map(x => x.id), ['a']);
  assert.deepEqual(L.counts(all), { all: 3, want: 1, reading: 1, finished: 1 });
});

test('font size and theme cycle stay in range', () => {
  assert.equal(L.stepFont(28, 1), 28);
  assert.equal(L.stepFont(14, -1), 14);
  assert.equal(L.stepFont(18, 1), 20);
  assert.equal(L.nextTheme('paper'), 'sepia');
  assert.equal(L.nextTheme('night'), 'paper');
});
