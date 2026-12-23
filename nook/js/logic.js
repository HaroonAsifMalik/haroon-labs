/* Nook - core logic (no DOM). Works in browser and Node (for tests). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NookLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STATUSES = ['want', 'reading', 'finished'];
  var THEMES = ['paper', 'sepia', 'night'];
  var FONT_MIN = 14, FONT_MAX = 28, FONT_STEP = 2;

  function fileType(name) {
    var m = /\.(epub|pdf)$/i.exec(String(name || ''));
    return m ? m[1].toLowerCase() : null;
  }

  // "the_great-gatsby.epub" -> "The great gatsby"
  function titleFromFile(name) {
    var base = String(name || '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!base) return 'Untitled';
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  function newBook(id, name, now) {
    return {
      id: id, title: titleFromFile(name), author: '', type: fileType(name),
      status: 'want', pos: null, pct: 0, addedAt: now, openedAt: 0, finishedAt: 0
    };
  }

  // Opening a book moves it to "reading"; 100% does not auto-finish, the reader decides.
  function onOpen(book, now) {
    book.openedAt = now;
    if (book.status === 'want') book.status = 'reading';
    return book;
  }

  function setStatus(book, status, now) {
    if (STATUSES.indexOf(status) < 0) return book;
    book.status = status;
    book.finishedAt = status === 'finished' ? now : 0;
    if (status === 'want') { book.pos = null; book.pct = 0; }
    return book;
  }

  function setProgress(book, pos, pct) {
    book.pos = pos;
    book.pct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    return book;
  }

  // Recently opened first, then recently added.
  function sortBooks(books) {
    return books.slice().sort(function (a, b) {
      return (b.openedAt || 0) - (a.openedAt || 0) || (b.addedAt || 0) - (a.addedAt || 0);
    });
  }

  function filterBooks(books, status, query) {
    var q = String(query || '').trim().toLowerCase();
    return sortBooks(books).filter(function (b) {
      if (status && status !== 'all' && b.status !== status) return false;
      if (!q) return true;
      return (b.title + ' ' + (b.author || '')).toLowerCase().indexOf(q) >= 0;
    });
  }

  function counts(books) {
    var c = { all: books.length, want: 0, reading: 0, finished: 0 };
    books.forEach(function (b) { if (c[b.status] != null) c[b.status]++; });
    return c;
  }

  function stepFont(size, dir) {
    var s = (Number(size) || 18) + dir * FONT_STEP;
    return Math.max(FONT_MIN, Math.min(FONT_MAX, s));
  }

  function nextTheme(theme) {
    return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  }

  return {
    STATUSES: STATUSES, THEMES: THEMES, FONT_MIN: FONT_MIN, FONT_MAX: FONT_MAX,
    fileType: fileType, titleFromFile: titleFromFile, newBook: newBook, onOpen: onOpen,
    setStatus: setStatus, setProgress: setProgress, sortBooks: sortBooks, filterBooks: filterBooks,
    counts: counts, stepFont: stepFont, nextTheme: nextTheme
  };
});
