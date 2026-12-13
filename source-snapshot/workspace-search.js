'use strict';

// Workspace search, extracted from the app shell.
//
// Why this file exists: `runSearch` in app.js was seven `.forEach` passes that
// joined two or three fields and asked `includes`. That is a lookup rule, not a
// renderer, and it missed the text people actually type in Persian: the Arabic
// yeh (ي) and the Persian yeh (ی), the Arabic kaf (ك) and the Persian kaf (ک),
// a ZWNJ inside a compound word, and a number typed with Persian digits all read
// the same to a person and compared unequal to `includes`. Folding both sides is
// the fix, and it is tested in node with no DOM and no fixtures.
//
// Nothing here reads DOM, storage or `window`: the caller hands in the
// workspace, and a label function for the date an event subtitle shows.
(() => {
  const root = globalThis;

  // Arabic diacritics and the tatweel are decoration; the reader does not type
  // them and `includes` treated them as different letters.
  const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;
  // ZWNJ is a spelling choice inside one word, not a word boundary, so it
  // becomes a space and the whitespace collapse below turns it into one.
  const ZERO_WIDTH = /[\u200B-\u200F\uFEFF]/g;

  /**
   * One canonical spelling for both the query and the stored text. Digits are
   * folded to ASCII so "1404" finds "۱۴۰۴" and the reverse, which matters for
   * every Jalali year, deadline and amount in this app.
   */
  function fold(value) {
    return String(value == null ? '' : value)
      .replace(ZERO_WIDTH, ' ')
      .replace(DIACRITICS, '')
      .replace(/[\u06F0-\u06F9]/g, digit => String(digit.charCodeAt(0) - 0x06F0))
      .replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x0660))
      .replace(/[\u0622\u0623\u0625]/g, 'ا')
      .replace(/\u0629/g, 'ه')
      .replace(/\u06C0/g, 'ه')
      .replace(/\u064A/g, 'ی')
      .replace(/\u0649/g, 'ی')
      .replace(/\u0626/g, 'ی')
      .replace(/\u0643/g, 'ک')
      .replace(/\u0624/g, 'و')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  // The same collections, in the same order, that the shell used to walk. The
  // order is the result order: a task and a note that both match are not
  // re-sorted by some score the old screen never had.
  const COLLECTIONS = [
    { type: 'task', label: 'کار', list: workspace => workspace.tasks, text: item => [item.title, item.description] },
    { type: 'project', label: 'پروژه', list: workspace => workspace.projects, text: item => [item.name, item.desc, item.stack] },
    { type: 'event', label: 'رویداد', list: workspace => workspace.events, text: item => [item.title, item.description], date: item => item.date },
    { type: 'note', label: 'یادداشت', list: workspace => workspace.notes, text: item => [item.title, item.content, item.tags] },
    { type: 'exam', label: 'درس کنکور ارشد', list: workspace => workspace.exam?.subjects, text: item => [item.name] },
    { type: 'domain', label: 'حوزه زندگی', list: workspace => workspace.domains, text: item => [item.name, item.desc, item.notes] },
    { type: 'plan', label: 'مسترپلن', list: workspace => workspace.plans, text: item => [item.title, item.vision] }
  ];

  function metaFor(collection, item, labelDate) {
    if (!collection.date) return collection.label;
    const label = labelDate(collection.date(item));
    // A caller without a calendar still gets a usable subtitle rather than a
    // dangling separator.
    return label ? collection.label + ' · ' + label : collection.label;
  }

  /**
   * Every record whose searchable text contains the folded query, in document
   * order, capped so the overlay never renders hundreds of buttons.
   * Returns the folded term too: the caller needs it to tell "type something"
   * apart from "nothing matched".
   */
  function searchWorkspace(workspace, query, options = {}) {
    const term = fold(query);
    if (!term) return { term: '', results: [] };
    const limit = Math.max(1, Number(options.limit) || 30);
    const labelDate = typeof options.labelDate === 'function' ? options.labelDate : () => '';
    const results = [];
    for (const collection of COLLECTIONS) {
      const list = collection.list(workspace || {});
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const haystack = fold(collection.text(item).filter(Boolean).join(' '));
        if (!haystack.includes(term)) continue;
        results.push({
          type: collection.type,
          id: String(item.id == null ? '' : item.id),
          title: String(item.title ?? item.name ?? ''),
          meta: metaFor(collection, item, labelDate)
        });
        if (results.length >= limit) return { term, results };
      }
    }
    return { term, results };
  }

  const api = Object.freeze({ fold, searchWorkspace, COLLECTIONS });

  if (typeof module === 'object' && module.exports) module.exports = api;
  root.K18Search = api;
})();
