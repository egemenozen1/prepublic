/* Prepublic report UI. Vanilla JS, no network access. Report data is only ever
   rendered with textContent; innerHTML is used for static icon markup only. */
(function () {
  'use strict';

  var payload = JSON.parse(document.getElementById('rr-data').textContent);
  var R = payload.report;
  var SEV = ['critical', 'high', 'medium', 'low', 'info'];
  var SEV_LABEL = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', info: 'Info' };
  var CATS = Object.keys(R.categories);
  var CAT_SHORT = { secrets: 'Secrets', history: 'Git history', files: 'Sensitive files', privacy: 'Personal data', hygiene: 'Hygiene', docs: 'Docs & license' };
  var STATUS_LABEL = { pass: 'Passed', fail: 'Failed', warn: 'Review', manual: 'Your call', skipped: 'Not run' };

  /* ---------- icons (static markup) ---------- */
  var GLYPH = {
    critical: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><rect x="1" y="1" width="10" height="10" rx="1.4" fill="currentColor"/></svg>',
    high: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M6 .9 11.4 10.8H.6z"/></svg>',
    medium: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M6 .6 11.4 6 6 11.4.6 6z"/></svg>',
    low: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    info: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="2.6" fill="currentColor"/></svg>',
  };
  var ST = {
    pass: '<svg class="st" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="currentColor" opacity=".14"/><path d="m5.6 9.2 2.3 2.3 4.6-4.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    fail: '<svg class="st" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="currentColor" opacity=".14"/><path d="m6.4 6.4 5.2 5.2m0-5.2-5.2 5.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    warn: '<svg class="st" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="currentColor" opacity=".14"/><path d="M9 5.4v4.4M9 12.6v.1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    manual: '<svg class="st" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="8" fill="currentColor" opacity=".14"/><circle cx="9" cy="9" r="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.8 9C5 6.7 6.8 5.6 9 5.6s4 1.1 5.2 3.4C13 11.3 11.2 12.4 9 12.4S5 11.3 3.8 9Z" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    skipped: '<svg class="st" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.4 2.4"/><path d="M6.2 9h5.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  };
  var I = {
    sun: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    moon: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.4 10.2A5.8 5.8 0 0 1 5.8 2.6a5.8 5.8 0 1 0 7.6 7.6Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    check: '<svg class="done" viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.4 2.9 2.9 6.1-6.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    checkSm: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.4 2.9 2.9 6.1-6.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    ext: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5h-2v7h7v-2M7 2.5h2.5V5M9.3 2.7 5.5 6.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    stamp: { blocked: '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1" y="1" width="10" height="10" fill="currentColor"/></svg>', review: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 .6 11.4 6 6 11.4.6 6z" fill="currentColor"/></svg>', clear: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 6.3 2.6 2.6L10 3.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"/></svg>' },
    mark: '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="3.2" height="18" rx=".7" fill="currentColor"/><path d="M8.7 3h6.1a5 5 0 0 1 0 10H8.7z" fill="currentColor"/></svg>',
  };

  /* ---------- tiny DOM helper ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v; // static markup only
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  function icon(markup, cls) { return h('span', { class: 'ic' + (cls ? ' ' + cls : ''), html: markup }); }
  function $(id) { return document.getElementById(id); }
  var nf = new Intl.NumberFormat();
  function n(x) { return nf.format(x || 0); }
  function plural(x, one, many) { return n(x) + ' ' + (x === 1 ? one : (many || one + 's')); }
  function bytes(b) { b = b || 0; return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b >= 1024 ? Math.round(b / 1024) + ' KB' : b + ' B'; }
  function rich(text) { return String(text).split('`').map(function (p, i) { return i % 2 ? h('code', { text: p, translate: 'no' }) : p; }); }
  function locText(l) { return l.path + (l.line ? ':' + l.line : ''); }
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- local-only preferences ---------- */
  function load(key, fallback) { try { var v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage unavailable in this viewer */ } }
  var reviewKey = 'prepublic:reviewed:' + R.repo.name;
  var reviewed = load(reviewKey, {}) || {};

  /* ---------- theme: follows the system unless the reader chooses ---------- */
  var themeBtn = $('theme');
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0e0f11' : '#edefea');
    themeBtn.innerHTML = t === 'dark' ? I.sun : I.moon;
    themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    themeBtn.title = themeBtn.getAttribute('aria-label');
  }
  var theme = load('prepublic:theme', null) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(theme);
  themeBtn.addEventListener('click', function () { theme = theme === 'dark' ? 'light' : 'dark'; applyTheme(theme); save('prepublic:theme', theme); });

  /* ---------- state (mirrored in the URL hash, so views can be linked) ---------- */
  var state = { tab: 'findings', sev: null, cat: null, q: '', hide: false, ids: null, idsLabel: '', sel: null };
  (function readHash() {
    try {
      var p = new URLSearchParams(location.hash.slice(1));
      if (['findings', 'checklist', 'coverage'].indexOf(p.get('tab')) !== -1) state.tab = p.get('tab');
      if (SEV.indexOf(p.get('sev')) !== -1) state.sev = p.get('sev');
      if (CATS.indexOf(p.get('cat')) !== -1) state.cat = p.get('cat');
      if (p.get('q')) state.q = p.get('q').slice(0, 200);
      if (p.get('f')) state.sel = p.get('f');
    } catch (e) { /* ignore a malformed hash */ }
  })();
  function writeHash() {
    var p = new URLSearchParams();
    if (state.tab !== 'findings') p.set('tab', state.tab);
    if (state.sev) p.set('sev', state.sev);
    if (state.cat) p.set('cat', state.cat);
    if (state.q) p.set('q', state.q);
    if (state.sel) p.set('f', state.sel);
    try { history.replaceState(null, '', p.toString() ? '#' + p.toString() : location.pathname + location.search); } catch (e) { /* not allowed in this viewer */ }
  }

  var wide = matchMedia('(min-width: 1101px)');

  /* ---------- the record ---------- */
  function renderHeader() {
    var crumb = $('crumb');
    crumb.append(h('b', { text: R.repo.name, translate: 'no' }));
    if (R.repo.head) crumb.append(h('span', { text: (R.repo.branch ? R.repo.branch + ' @ ' : '') + R.repo.head, translate: 'no' }));
    document.title = R.verdict.label + ': ' + R.repo.name + ' (Prepublic)';
  }

  function renderFields() {
    var w = R.coverage.worktree, hi = R.coverage.history, gl = R.coverage.gitleaks || {};
    var d = new Date(R.generatedAt);
    var when = isNaN(d) ? R.generatedAt : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
    var fields = [
      ['Repository', R.repo.name],
      ['Revision', R.repo.head ? (R.repo.branch ? R.repo.branch + ' @ ' : '') + R.repo.head : 'No commits yet'],
      ['Inspected', plural(w.files, 'file') + (hi.enabled ? ', ' + plural(hi.commitsScanned, 'commit') : '')],
      ['Engines', gl.ran ? 'Built-in + Gitleaks ' + gl.version : 'Built-in rules'],
      ['Issued', when],
    ];
    var dl = $('fields');
    fields.forEach(function (f) { dl.append(h('div', null, h('dt', { text: f[0] }), h('dd', { text: f[1], title: f[1], translate: 'no' }))); });
  }

  function renderVerdict() {
    var v = R.verdict;
    var stamp = { blocked: ['Not cleared', 's-critical'], review: ['Review required', 's-medium'], clear: ['No blockers found', 's-pass'] }[v.level];
    var lede;
    if (v.level === 'blocked') {
      lede = [h('b', { text: plural(v.blockers, 'issue') }), v.blockers === 1 ? ' blocks' : ' block', ' publication',
        v.toReview ? [' and ', h('b', { text: n(v.toReview) }), ' more ', v.toReview === 1 ? 'needs' : 'need', ' a decision.'] : '.',
        ' Fix them before this repository goes public.'];
    } else if (v.level === 'review') {
      lede = ['Nothing blocks publication, but ', h('b', { text: plural(v.toReview, 'finding') }), v.toReview === 1 ? ' needs' : ' need', ' a decision first.'];
    } else {
      lede = ['Nothing in the tracked files or the Git history blocks publication. Finish the manual steps in the checklist, then publish.'];
    }
    $('verdict').append(
      h('p', { class: 'stamp ' + stamp[1] }, icon(I.stamp[v.level]), stamp[0].toUpperCase()),
      h('h1', { id: 'verdict-title', text: v.label }),
      h('p', { class: 'lede' }, lede));
  }

  function renderGauge() {
    var auto = R.checklist.filter(function (c) { return c.status !== 'manual'; });
    var manual = R.checklist.length - auto.length;
    var counts = { pass: 0, warn: 0, fail: 0, skipped: 0 };
    auto.forEach(function (c) { counts[c.status]++; });
    var order = ['pass', 'warn', 'fail', 'skipped'];
    var sorted = auto.slice().sort(function (a, b) { return order.indexOf(a.status) - order.indexOf(b.status); });
    $('gauge').append(
      h('div', { class: 'gauge-top' },
        h('b', null, String(counts.pass), h('small', { text: ' of ' + auto.length + ' checks pass' })),
        h('span', { text: manual ? plural(manual, 'manual step') + ' left' : '' })),
      h('div', { class: 'segments', role: 'img', 'aria-label': counts.pass + ' of ' + auto.length + ' automated checks passed' },
        sorted.map(function (c) { return h('i', { class: 's-' + c.status, title: c.label + ': ' + STATUS_LABEL[c.status] }); })),
      h('div', { class: 'gauge-legend' }, order.filter(function (s) { return counts[s]; }).map(function (s) {
        return h('span', { class: 's-' + s }, h('i', { 'aria-hidden': 'true' }), h('em', { text: STATUS_LABEL[s] + ' ' + counts[s] }));
      })),
      h('p', { class: 'gauge-score', text: 'Readiness score ' + R.score + ' of 100' }));
  }

  /* ---------- exposure ledger: one mark per finding ---------- */
  var ledgerEl = $('ledger');
  function renderLegend() {
    var box = $('legend');
    box.textContent = '';
    SEV.forEach(function (s) {
      var c = R.counts[s];
      box.append(h('button', { type: 'button', class: 'sevbtn' + (c ? '' : ' zero'), 'aria-pressed': state.sev === s ? 'true' : 'false', disabled: c ? null : true,
        onclick: function () { setFilter(state.sev === s ? null : s, state.cat); } },
        h('span', { class: 's-' + s, html: GLYPH[s] }), SEV_LABEL[s], h('b', { text: String(c) })));
    });
  }
  function renderLedger() {
    ledgerEl.textContent = '';
    if (!R.findings.length) $('ledger-hint').textContent = 'All six categories were checked and came back clear.';
    CATS.forEach(function (cat) {
      var items = R.findings.filter(function (f) { return f.category === cat; });
      var label = CAT_SHORT[cat] || R.categories[cat].label;
      var marks = h('div', { class: 'marks' });
      if (!items.length) marks.append(h('span', { class: 'clear' }, icon(I.checkSm), 'Clear'));
      items.forEach(function (f) {
        marks.append(h('button', { type: 'button', class: 'mk c-' + f.severity + (reviewed[f.id] ? ' reviewed' : ''), 'data-id': f.id,
          'aria-current': state.sel === f.id ? 'true' : 'false', 'aria-label': SEV_LABEL[f.severity] + ': ' + f.title, title: SEV_LABEL[f.severity] + ' · ' + f.title,
          onclick: function () { openFinding(f.id); } }));
      });
      ledgerEl.append(h('div', { class: 'lrow', role: 'listitem' },
        h('button', { type: 'button', class: 'lcat', 'aria-pressed': state.cat === cat ? 'true' : 'false', title: R.categories[cat].blurb,
          onclick: function () { setFilter(state.sev, state.cat === cat ? null : cat); } }, h('span', { text: label })),
        marks,
        h('span', { class: 'lcount', 'aria-label': plural(items.length, 'finding'), text: String(items.length) })));
    });
  }
  function introLedger() {
    if (reduceMotion) return;
    var marks = ledgerEl.querySelectorAll('.mk');
    if (!marks.length) return;
    ledgerEl.classList.add('intro');
    marks.forEach(function (m, i) { m.style.transitionDelay = Math.min(i * 22, 600) + 'ms'; });
    requestAnimationFrame(function () { requestAnimationFrame(function () { ledgerEl.classList.remove('intro'); }); });
    setTimeout(function () { marks.forEach(function (m) { m.style.transitionDelay = ''; }); }, 1100);
  }
  function setFilter(sev, cat) {
    state.sev = sev; state.cat = cat; state.ids = null; state.idsLabel = '';
    setTab('findings');
    update();
  }
  function openFinding(id) {
    state.ids = null; state.idsLabel = '';
    var f = byId(id);
    if (f && !matches(f)) { state.sev = null; state.cat = null; state.q = ''; state.hide = false; $('q').value = ''; $('hide-reviewed').checked = false; }
    state.sel = id;
    setTab('findings');
    update();
    var row = document.querySelector('#list .row[data-id="' + id + '"]');
    if (row) {
      row.focus({ preventScroll: true });
      (wide.matches ? $('main') : row).scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  /* ---------- tabs ---------- */
  var TABS = [['findings', 'Findings', String(R.findings.length)], ['checklist', 'Checklist', null], ['coverage', 'Coverage', null]];
  function renderTabs() {
    var auto = R.checklist.filter(function (c) { return c.status !== 'manual'; });
    TABS[1][2] = auto.filter(function (c) { return c.status === 'pass'; }).length + '/' + auto.length;
    var tl = $('tabs');
    TABS.forEach(function (t, i) {
      tl.append(h('button', { type: 'button', role: 'tab', id: 'tab-' + t[0], class: 'tab', 'aria-controls': 'panel-' + t[0], 'aria-selected': state.tab === t[0] ? 'true' : 'false', tabindex: state.tab === t[0] ? '0' : '-1',
        onclick: function () { setTab(t[0]); writeHash(); },
        onkeydown: function (e) {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          var next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0];
          setTab(next); writeHash(); $('tab-' + next).focus();
        } }, t[1], t[2] != null ? h('span', { text: t[2] }) : null));
    });
  }
  function setTab(name) {
    state.tab = name;
    TABS.forEach(function (t) {
      var on = t[0] === name;
      var b = $('tab-' + t[0]);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      $('panel-' + t[0]).hidden = !on;
    });
  }

  /* ---------- findings ---------- */
  function matches(f) {
    if (state.ids && state.ids.indexOf(f.id) === -1) return false;
    if (state.sev && f.severity !== state.sev) return false;
    if (state.cat && f.category !== state.cat) return false;
    if (state.hide && reviewed[f.id]) return false;
    if (state.q) {
      var hay = (f.title + ' ' + f.summary + ' ' + f.ruleId + ' ' + f.locations.map(locText).join(' ')).toLowerCase();
      if (hay.indexOf(state.q.toLowerCase()) === -1) return false;
    }
    return true;
  }
  function byId(id) { for (var i = 0; i < R.findings.length; i++) if (R.findings[i].id === id) return R.findings[i]; return null; }

  function renderFilters(shown) {
    var box = $('filters');
    box.textContent = '';
    var chips = [];
    function chip(label, clear) { chips.push(h('button', { type: 'button', class: 'chip', 'aria-label': 'Remove filter: ' + label, onclick: function () { clear(); update(); } }, label, icon(I.x))); }
    if (state.ids) chip(state.idsLabel, function () { state.ids = null; state.idsLabel = ''; });
    if (state.sev) chip(SEV_LABEL[state.sev], function () { state.sev = null; });
    if (state.cat) chip(CAT_SHORT[state.cat] || state.cat, function () { state.cat = null; });
    if (state.q) chip('“' + state.q + '”', function () { state.q = ''; $('q').value = ''; });
    if (state.hide) chip('Reviewed hidden', function () { state.hide = false; $('hide-reviewed').checked = false; });
    if (chips.length > 1) chips.push(h('button', { type: 'button', class: 'chip clearall', onclick: clearAll }, 'Clear all'));
    chips.forEach(function (c) { box.appendChild(c); });
    var done = R.findings.filter(function (f) { return reviewed[f.id]; }).length;
    $('result-count').textContent = (shown.length === R.findings.length ? plural(shown.length, 'finding') : 'Showing ' + n(shown.length) + ' of ' + plural(R.findings.length, 'finding')) + ', ' + n(done) + ' reviewed';
  }
  function clearAll() {
    state.sev = null; state.cat = null; state.q = ''; state.hide = false; state.ids = null; state.idsLabel = '';
    $('q').value = ''; $('hide-reviewed').checked = false;
    update();
  }

  function renderList(shown) {
    var list = $('list');
    list.textContent = '';
    if (!shown.length) {
      list.append(R.findings.length
        ? h('div', { class: 'empty filtered' }, h('h3', { text: 'No findings match these filters' }), h('p', { text: 'Remove a filter or clear them all to see every finding.' }), h('button', { type: 'button', class: 'btn', onclick: clearAll }, 'Clear filters'))
        : h('div', { class: 'empty' }, h('h3', { text: 'Nothing to fix' }),
          h('p', { text: 'Prepublic checked every tracked file and the full local history and found nothing to flag. ' + (function () { var m = R.checklist.filter(function (c) { return c.status === 'manual'; }).length; return m ? plural(m, 'manual step') + (m === 1 ? ' is' : ' are') + ' still yours to confirm before you publish.' : 'Review the coverage notes before you publish.'; })() }),
          h('button', { type: 'button', class: 'btn', onclick: function () { setTab('checklist'); writeHash(); } }, 'Open the checklist')));
      return;
    }
    CATS.forEach(function (cat) {
      var items = shown.filter(function (f) { return f.category === cat; });
      if (!items.length) return;
      var ul = h('ul', { class: 'rows' });
      items.forEach(function (f) { ul.append(renderRow(f)); });
      list.append(h('section', { class: 'group', 'aria-label': R.categories[cat].label }, h('h3', null, R.categories[cat].label, h('span', { text: String(items.length) })), ul));
    });
  }

  function renderRow(f) {
    var where = f.locations.length ? locText(f.locations[0]) + (f.totalLocations > 1 ? '  +' + (f.totalLocations - 1) : '') : R.categories[f.category].label;
    var selected = state.sel === f.id;
    var flags = [];
    if (f.inHistory) flags.push(h('span', { class: 'flag hot', text: 'In history' }));
    if (f.confirmedBy) flags.push(h('span', { class: 'flag ok', text: 'Gitleaks agrees' }));
    if (f.source === 'gitleaks') flags.push(h('span', { class: 'flag', text: 'Gitleaks' }));
    var btn = h('button', { type: 'button', class: 'row c-' + f.severity + (reviewed[f.id] ? ' is-reviewed' : ''), 'data-id': f.id,
      'aria-current': selected ? 'true' : 'false', 'aria-expanded': wide.matches ? null : (selected ? 'true' : 'false'),
      onclick: function () { select(state.sel === f.id && !wide.matches ? null : f.id, true); },
      onkeydown: rowKeys },
      h('span', { class: 's-' + f.severity, title: SEV_LABEL[f.severity], html: GLYPH[f.severity] }),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: f.title }), h('span', { class: 'row-where', text: where, translate: 'no' }), h('span', { class: 'sr-only', text: ', ' + SEV_LABEL[f.severity] + (reviewed[f.id] ? ', reviewed' : '') })),
      h('span', { class: 'row-side' }, flags, reviewed[f.id] ? icon(I.check) : null));
    var li = h('li', null, btn);
    if (selected && !wide.matches) li.append(h('div', { class: 'inline-detail' }, renderDetail(f)));
    return li;
  }
  function rowKeys(e) {
    var k = e.key;
    if (k !== 'ArrowDown' && k !== 'ArrowUp' && k !== 'j' && k !== 'k') return;
    e.preventDefault();
    var rows = Array.prototype.slice.call(document.querySelectorAll('#list .row'));
    var i = rows.indexOf(e.currentTarget) + (k === 'ArrowDown' || k === 'j' ? 1 : -1);
    if (i < 0 || i >= rows.length) return;
    var id = rows[i].getAttribute('data-id');
    if (wide.matches) select(id, false);
    var target = document.querySelector('#list .row[data-id="' + id + '"]');
    if (target) target.focus();
  }

  function select(id, fromClick) {
    state.sel = id;
    writeHash();
    renderList(R.findings.filter(matches));
    renderSide(true);
    markCurrent();
    if (fromClick && id) {
      var row = document.querySelector('#list .row[data-id="' + id + '"]');
      if (row) row.focus({ preventScroll: true });
    }
  }
  function markCurrent() {
    ledgerEl.querySelectorAll('.mk').forEach(function (m) { m.setAttribute('aria-current', m.getAttribute('data-id') === state.sel ? 'true' : 'false'); });
  }

  function renderSide(animate) {
    var panel = $('detail');
    panel.textContent = '';
    var f = wide.matches && state.sel && byId(state.sel);
    panel.parentElement.classList.toggle('solo', !f);
    panel.className = 'detail' + (f ? ' c-' + f.severity : '');
    if (!f) return;
    var d = renderDetail(f);
    if (animate && !reduceMotion) d.classList.add('d-enter');
    panel.append(d);
    panel.scrollTop = 0;
  }

  function renderDetail(f) {
    var cat = R.categories[f.category];
    var d = h('article', { class: 'd c-' + f.severity, 'aria-labelledby': 'dt-' + f.id });
    d.append(h('header', null,
      h('div', { class: 'd-meta' },
        h('span', { class: 'sev' }, icon(GLYPH[f.severity]), SEV_LABEL[f.severity]),
        h('span', { text: cat.label }),
        f.confidence !== 'high' ? h('span', { text: f.confidence === 'medium' ? 'Medium confidence' : 'Low confidence' }) : null,
        f.inHistory ? h('span', { class: 's-critical', text: 'Also in Git history' }) : null,
        f.confirmedBy ? h('span', { class: 's-pass', text: 'Confirmed by Gitleaks' }) : null),
      h('h2', { id: 'dt-' + f.id, text: f.title }),
      h('p', { class: 'd-summary', text: f.summary })));

    if (f.evidence.length) {
      d.append(h('section', null, h('h3', { text: 'Evidence' }),
        h('pre', { class: 'evidence', translate: 'no' }, f.evidence.map(function (e, i) { return [evidence(e), i < f.evidence.length - 1 ? '\n' : '']; }))));
    }
    if (f.actions.length) d.append(h('section', null, h('h3', { text: 'How to fix it' }), h('ol', null, f.actions.map(function (a) { return h('li', null, h('span', null, rich(a))); }))));
    if (f.commands.length) {
      var cmd = f.commands.join('\n');
      d.append(h('section', null, h('h3', { text: f.commands.length > 1 ? 'Commands' : 'Command' }),
        h('pre', { class: 'cmd', translate: 'no' }, h('code', { text: cmd }), h('button', { type: 'button', class: 'btn', onclick: function () { copy(cmd); } }, 'Copy'))));
    }
    if (f.locations.length) {
      var hasLine = f.locations.some(function (l) { return l.line; });
      var hasCommit = f.locations.some(function (l) { return l.commit; });
      var hasNote = f.locations.some(function (l) { return l.note; });
      var shownLocs = f.locations.slice(0, 12);
      d.append(h('section', null, h('h3', { text: 'Where' }),
        h('table', { class: 'locs' },
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Path' }), hasLine ? h('th', { scope: 'col', text: 'Line' }) : null, hasCommit ? h('th', { scope: 'col', text: 'Commit' }) : null, hasNote ? h('th', { scope: 'col', text: 'Note' }) : null)),
          h('tbody', null, shownLocs.map(function (l) {
            return h('tr', null, h('td', { text: l.path, translate: 'no' }), hasLine ? h('td', { class: 'n', text: l.line ? String(l.line) : '' }) : null,
              hasCommit ? h('td', { class: 'n', text: l.commit || '' }) : null, hasNote ? h('td', { class: 'n', text: l.note || '' }) : null);
          }))),
        f.totalLocations > shownLocs.length ? h('p', { class: 'locs-more', text: n(f.totalLocations - shownLocs.length) + ' more in the JSON export.' }) : null));
    }
    if (f.why) d.append(h('section', null, h('h3', { text: 'Why it matters' }), h('p', null, rich(f.why))));
    if (f.references.length) {
      d.append(h('section', null, h('h3', { text: 'Learn more' }), h('div', { class: 'refs' }, f.references.map(function (r) {
        return h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.label, icon(I.ext));
      }))));
    }
    var rb = h('button', { type: 'button', class: 'btn review-btn', 'aria-pressed': reviewed[f.id] ? 'true' : 'false', onclick: function () {
      if (reviewed[f.id]) delete reviewed[f.id]; else reviewed[f.id] = 1;
      save(reviewKey, reviewed);
      rb.setAttribute('aria-pressed', reviewed[f.id] ? 'true' : 'false');
      rb.lastChild.textContent = reviewed[f.id] ? 'Reviewed' : 'Mark as reviewed';
      toast(reviewed[f.id] ? 'Marked as reviewed' : 'Marked as not reviewed');
      var shown = R.findings.filter(matches);
      renderList(shown); renderFilters(shown); renderLedger(); markCurrent();
    } }, icon(I.checkSm), h('span', { text: reviewed[f.id] ? 'Reviewed' : 'Mark as reviewed' }));
    d.append(h('footer', { class: 'd-foot' }, h('span', { class: 'rule', text: f.ruleId, translate: 'no' }), rb));
    return d;
  }

  /* Redacted values render as solid marks: the value is gone, its place is kept. */
  function evidence(text) {
    var out = [];
    var re = /‹redacted:([a-z0-9-]+)›/g;
    var last = 0, m;
    while ((m = re.exec(text))) {
      out.push(text.slice(last, m.index));
      out.push(h('span', { class: 'redact', role: 'img', 'aria-label': 'redacted ' + m[1].replace(/-/g, ' '), title: 'Value removed (' + m[1] + ')' }));
      last = re.lastIndex;
    }
    out.push(text.slice(last));
    return out;
  }

  /* ---------- checklist & coverage ---------- */
  function renderChecklist() {
    var panel = $('panel-checklist');
    var auto = R.checklist.filter(function (c) { return c.status !== 'manual'; });
    var manual = R.checklist.filter(function (c) { return c.status === 'manual'; });
    function list(items) {
      return h('ul', { class: 'checks' }, items.map(function (c) {
        var related = c.related && c.related.length;
        return h('li', null,
          h('span', { class: 's-' + c.status, html: ST[c.status] }),
          h('div', null, h('span', { class: 'lbl', text: c.label }), h('span', { class: 'det', text: c.detail || '' }),
            related ? h('button', { type: 'button', class: 'linkbtn', onclick: function () {
              state.ids = c.related; state.idsLabel = c.label; state.sev = null; state.cat = null;
              setTab('findings'); update(); $('main').focus({ preventScroll: true });
            } }, 'Show ' + plural(c.related.length, 'finding')) : null),
          h('span', { class: 'stw s-' + c.status, text: STATUS_LABEL[c.status] }));
      }));
    }
    panel.append(h('div', { class: 'cols2' },
      h('div', null, h('h2', { class: 'sub', text: 'Automated checks' }), h('p', { class: 'sub', text: 'What Prepublic verified in this scan.' }), list(auto)),
      h('div', null, h('h2', { class: 'sub', text: 'Before you publish' }), h('p', { class: 'sub', text: 'Steps no scanner can take for you.' }), list(manual))));
  }

  function renderCoverage() {
    var w = R.coverage.worktree, hi = R.coverage.history, gl = R.coverage.gitleaks || {};
    var facts = [
      ['Tracked files', n(w.files) + ' inspected, ' + n(w.textFiles) + ' content-scanned (' + bytes(w.bytes) + ')'],
      ['Skipped content', n(w.binary) + ' binary, ' + n(w.skippedLarge) + ' over ' + Math.round(w.maxFileBytes / 1048576) + ' MB' + (w.symlinks ? ', ' + plural(w.symlinks, 'symlink') : '')],
      ['Untracked files', plural(w.untracked, 'file') + ' checked by name only'],
      ['Git history', hi.enabled ? n(hi.commitsScanned) + ' of ' + plural(hi.commits, 'commit') + ' on ' + plural(hi.refs, 'ref') + ', ' + bytes(hi.patchBytes) + ' of patches' + (hi.truncated ? ' (stopped early)' : '') : 'Not scanned'],
      ['Secret engines', 'Built-in rules' + (gl.ran ? ' and Gitleaks ' + gl.version : '; Gitleaks ' + (gl.mode === 'off' ? 'disabled' : (gl.error || 'did not run')))],
      ['Suppressions', R.suppressed.config ? R.suppressed.config + ': ' + plural(R.suppressed.paths, 'path') + ', ' + plural(R.suppressed.rules, 'finding') : 'None'],
      ['Duration', (R.durationMs / 1000).toFixed(1) + ' s, read-only, offline'],
    ];
    var dl = h('dl', { class: 'facts' });
    facts.forEach(function (f) { dl.append(h('dt', { text: f[0] }), h('dd', { text: f[1] })); });
    $('panel-coverage').append(h('div', { class: 'cols2' },
      h('div', null, h('h2', { class: 'sub', text: 'What was scanned' }), h('p', { class: 'sub', text: 'Everything ran on this machine. Nothing was sent anywhere.' }), dl),
      h('div', null, h('h2', { class: 'sub', text: 'Limitations' }), h('p', { class: 'sub', text: 'A clean result is not a guarantee. Keep these in mind.' }), h('ul', { class: 'limits' }, R.limitations.map(function (l) { return h('li', { text: l }); })))));
  }

  function renderFooter() {
    $('foot').append(icon(I.mark),
      h('span', { text: 'Prepublic ' + R.tool.version + '. Generated locally; this page makes no network requests.' }),
      h('span', { text: 'Secret values are never included. Personal paths and emails are masked.' }));
  }

  /* ---------- updates ---------- */
  function update() {
    var shown = R.findings.filter(matches);
    if (wide.matches && (!state.sel || !shown.some(function (f) { return f.id === state.sel; }))) state.sel = shown.length ? shown[0].id : null;
    writeHash();
    renderLegend();
    ledgerEl.querySelectorAll('.lcat').forEach(function (b, i) { b.setAttribute('aria-pressed', state.cat === CATS[i] ? 'true' : 'false'); });
    markCurrent();
    renderFilters(shown);
    renderList(shown);
    renderSide(false);
  }

  /* ---------- export, copy, toast ---------- */
  var toastTimer;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast('Copied to clipboard'); }, function () { toast('Copy failed. Select the text instead.'); });
    else toast('Copy is unavailable here. Select the text instead.');
  }
  function download(name, type, text) {
    var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: type })), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast('Saved ' + name);
  }
  var fileBase = 'prepublic-' + R.repo.name.replace(/[^\w.-]+/g, '-') + '-' + R.generatedAt.slice(0, 10);
  var menuBtn = $('export'), menu = $('export-menu');
  function closeMenu(focus) { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); if (focus) menuBtn.focus(); }
  menuBtn.addEventListener('click', function () {
    var open = menu.hidden;
    menu.hidden = !open; menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) menu.querySelector('button').focus();
  });
  menu.addEventListener('keydown', function (e) {
    var items = Array.prototype.slice.call(menu.querySelectorAll('button'));
    var i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    if (e.key === 'Escape') closeMenu(true);
  });
  document.addEventListener('click', function (e) { if (!menu.hidden && !e.target.closest('.menu-wrap')) closeMenu(false); });
  menu.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-export]');
    if (!b) return;
    closeMenu(false);
    var kind = b.getAttribute('data-export');
    if (kind === 'md') download(fileBase + '.md', 'text/markdown', payload.markdown);
    else if (kind === 'json') download(fileBase + '.json', 'application/json', JSON.stringify(R, null, 2));
    else window.print();
  });

  /* Print: paper theme, every finding expanded. */
  var printTheme = null;
  window.addEventListener('beforeprint', function () {
    printTheme = theme; applyTheme('light');
    var list = $('list');
    list.textContent = '';
    CATS.forEach(function (cat) {
      var items = R.findings.filter(function (f) { return f.category === cat; });
      if (!items.length) return;
      list.append(h('section', { class: 'group' }, h('h3', null, R.categories[cat].label, h('span', { text: String(items.length) })), items.map(renderDetail)));
    });
  });
  window.addEventListener('afterprint', function () { if (printTheme) applyTheme(printTheme); update(); });

  /* ---------- global keys ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      e.preventDefault(); setTab('findings'); $('q').focus();
    }
  });
  var q = $('q');
  q.value = state.q;
  var qTimer;
  q.addEventListener('input', function () { clearTimeout(qTimer); qTimer = setTimeout(function () { state.q = q.value.trim(); update(); }, 80); });
  q.addEventListener('keydown', function (e) { if (e.key === 'Escape' && q.value) { q.value = ''; state.q = ''; update(); } });
  $('hide-reviewed').addEventListener('change', function (e) { state.hide = e.target.checked; update(); });
  wide.addEventListener('change', function () { update(); });

  /* ---------- boot ---------- */
  renderHeader();
  renderFields();
  renderVerdict();
  renderGauge();
  renderLedger();
  renderTabs();
  renderChecklist();
  renderCoverage();
  renderFooter();
  setTab(state.tab);
  if (!wide.matches && state.sel && !byId(state.sel)) state.sel = null;
  update();
  introLedger();
})();
