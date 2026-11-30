/* Prepublic report UI. Vanilla JS, no network access. Report data is only ever
   rendered with textContent; innerHTML is used for static icon markup only.
   LUCIDE (icon markup) is defined by icons.js, which is prepended to this file. */
(function () {
  'use strict';

  var payload = JSON.parse(document.getElementById('rr-data').textContent);
  var R = payload.report;
  var SEV = ['critical', 'high', 'medium', 'low', 'info'];
  var SEV_LABEL = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low', info: 'Info' };
  var CATS = Object.keys(R.categories);
  var CAT_SHORT = { secrets: 'Secrets', history: 'Git history', files: 'Sensitive files', privacy: 'Personal data', hygiene: 'Hygiene', docs: 'Docs & license' };
  var CAT_ICON = { secrets: 'key-round', history: 'history', files: 'file-warning', privacy: 'fingerprint', hygiene: 'sparkles', docs: 'scale' }; // prepublic:allow (icon names)
  var STATUS_LABEL = { pass: 'Passed', fail: 'Failed', warn: 'Review', manual: 'Your call', skipped: 'Not run' };
  var STATUS_ICON = { pass: 'circle-check', fail: 'circle-x', warn: 'circle-alert', manual: 'user-check', skipped: 'circle-dashed' };
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- icons (static markup) ---------- */
  function svgIcon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (LUCIDE[name] || '') + '</svg>';
  }
  var GLYPH = { /* severity shapes, so meaning never rests on color alone */
    critical: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><rect x="1.2" y="1.2" width="9.6" height="9.6" rx="2.2" fill="currentColor"/></svg>',
    high: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M6 1.1c.4 0 .7.2.9.5l4.2 7.6c.4.7-.1 1.6-.9 1.6H1.8c-.8 0-1.3-.9-.9-1.6l4.2-7.6c.2-.3.5-.5.9-.5Z"/></svg>',
    medium: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><rect x="2.4" y="2.4" width="7.2" height="7.2" rx="1.6" transform="rotate(45 6 6)" fill="currentColor"/></svg>',
    low: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.1" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
    info: '<svg class="glyph" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="2.6" fill="currentColor"/></svg>',
  };

  /* ---------- tiny DOM helpers ---------- */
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
  var SVGNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs) { var el = document.createElementNS(SVGNS, tag); for (var k in attrs) el.setAttribute(k, attrs[k]); for (var i = 2; i < arguments.length; i++) if (arguments[i]) el.appendChild(arguments[i]); return el; }
  function ic(name, cls) { return h('span', { class: 'ic' + (cls ? ' ' + cls : ''), html: svgIcon(name) }); }
  function glyph(sev) { return h('span', { class: 'ic c-' + sev, html: GLYPH[sev] }); }
  function $(id) { return document.getElementById(id); }
  var nf = new Intl.NumberFormat();
  function n(x) { return nf.format(x || 0); }
  function plural(x, one, many) { return n(x) + ' ' + (x === 1 ? one : (many || one + 's')); }
  function bytes(b) { b = b || 0; return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b >= 1024 ? Math.round(b / 1024) + ' KB' : b + ' B'; }
  function rich(text) { return String(text).split('`').map(function (p, i) { return i % 2 ? h('code', { text: p, translate: 'no' }) : p; }); }
  function locText(l) { return l.path + (l.line ? ':' + l.line : ''); }
  document.querySelectorAll('[data-icon]').forEach(function (el) { el.classList.add('ic'); el.innerHTML = svgIcon(el.getAttribute('data-icon')); });

  /* ---------- local-only preferences ---------- */
  function load(key, fallback) { try { var v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage unavailable in this viewer */ } }
  var reviewKey = 'prepublic:reviewed:' + R.repo.name;
  var reviewed = load(reviewKey, {}) || {};

  /* ---------- theme: follows the system unless the reader chooses ---------- */
  var root = document.documentElement;
  var themeBtn = $('theme');
  function applyTheme(t) {
    root.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#07090d' : '#edf0f5');
    themeBtn.innerHTML = svgIcon(t === 'dark' ? 'sun' : 'moon');
    themeBtn.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    themeBtn.title = themeBtn.getAttribute('aria-label');
  }
  var theme = load('prepublic:theme', null) || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  applyTheme(theme);
  themeBtn.addEventListener('click', function () {
    theme = theme === 'dark' ? 'light' : 'dark';
    transition(function () { applyTheme(theme); });
    save('prepublic:theme', theme);
  });
  root.classList.add('v-' + R.verdict.level);

  /* View transitions where the browser has them; a plain update otherwise. */
  function transition(fn) {
    if (!reduceMotion && document.startViewTransition) {
      try {
        var vt = document.startViewTransition(fn);
        var quiet = function () { /* a skipped transition is harmless */ };
        if (vt.ready) vt.ready.catch(quiet);
        if (vt.finished) vt.finished.catch(quiet);
        return;
      } catch (e) { /* fall through */ }
    }
    fn();
  }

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
  var autoChecks = R.checklist.filter(function (c) { return c.status !== 'manual'; });
  var manualChecks = R.checklist.filter(function (c) { return c.status === 'manual'; });

  /* ---------- header ---------- */
  function renderHeader() {
    var crumb = $('crumb');
    crumb.append(h('b', { text: R.repo.name, translate: 'no' }));
    if (R.repo.head) crumb.append(h('span', { translate: 'no' }, ic('git-branch'), (R.repo.branch ? R.repo.branch + ' @ ' : '') + R.repo.head));
    document.title = R.verdict.label + ': ' + R.repo.name + ' (Prepublic)';
    $('export-ic').replaceWith(ic('download'));
  }

  /* ---------- verdict ---------- */
  function renderVerdict() {
    var v = R.verdict;
    var status = { blocked: ['Not cleared', 'shield-alert'], review: ['Review required', 'shield-question-mark'], clear: ['No blockers found', 'shield-check'] }[v.level];
    var lede, cta = [];
    if (v.level === 'blocked') {
      lede = [h('b', { text: plural(v.blockers, 'issue') }), v.blockers === 1 ? ' blocks' : ' block', ' publication',
        v.toReview ? [' and ', h('b', { text: n(v.toReview) }), ' more ', v.toReview === 1 ? 'needs' : 'need', ' a decision.'] : '.',
        ' Fix them before this repository goes public.'];
      cta.push(h('button', { type: 'button', class: 'btn primary', onclick: function () { showIds(idsWhere(function (f) { return f.severity === 'critical' || f.severity === 'high'; }), 'Blockers'); } },
        ic('shield-alert'), 'Review ' + plural(v.blockers, 'blocker')));
    } else if (v.level === 'review') {
      lede = ['Nothing blocks publication, but ', h('b', { text: plural(v.toReview, 'finding') }), v.toReview === 1 ? ' needs' : ' need', ' a decision first.'];
      cta.push(h('button', { type: 'button', class: 'btn primary', onclick: function () { setFilter('medium', null); focusMain(); } }, ic('circle-alert'), 'Review ' + plural(v.toReview, 'finding')));
    } else {
      lede = ['Nothing in the tracked files or the Git history blocks publication. Finish the manual steps in the checklist, then publish.'];
    }
    cta.push(h('button', { type: 'button', class: 'btn', onclick: function () { setTab('checklist'); writeHash(); focusMain(); } }, ic('list-checks'), 'Open the checklist'));

    var w = R.coverage.worktree, hi = R.coverage.history, gl = R.coverage.gitleaks || {};
    var d = new Date(R.generatedAt);
    var when = isNaN(d) ? R.generatedAt : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
    var specs = [
      ['Revision', R.repo.head ? (R.repo.branch ? R.repo.branch + ' @ ' : '') + R.repo.head : 'No commits yet'],
      ['Inspected', plural(w.files, 'file') + (hi.enabled ? ', ' + plural(hi.commitsScanned, 'commit') : '')],
      ['Engines', gl.ran ? 'Built-in + Gitleaks ' + gl.version : 'Built-in rules'],
      ['Issued', when],
    ];
    var title = h('h1', { id: 'verdict-title', text: v.label });
    $('verdict').append(
      h('p', { class: 'status' }, ic(status[1]), status[0]),
      title,
      h('p', { class: 'lede' }, lede),
      h('div', { class: 'cta' }, cta),
      h('dl', { class: 'specs' }, specs.map(function (f) { return h('div', null, h('dt', { text: f[0] }), h('dd', { text: f[1], title: f[1], translate: 'no' })); })));
    if (!reduceMotion && title.animate) title.animate([{ fontWeight: 340, letterSpacing: '-0.02em' }, { fontWeight: 680, letterSpacing: '-0.045em' }], { duration: 1100, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  function idsWhere(pred) { return R.findings.filter(pred).map(function (f) { return f.id; }); }
  function showIds(ids, label) {
    state.ids = ids; state.idsLabel = label; state.sev = null; state.cat = null; state.sel = null;
    setTab('findings'); update(); focusMain();
  }
  function focusMain() { var m = $('main'); m.focus({ preventScroll: true }); m.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); }

  /* ---------- stat cards ---------- */
  function countUp(el, to) {
    el.textContent = n(to);
    if (reduceMotion || !to) return;
    var t0 = performance.now(), dur = 900;
    (function tick(t) {
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = n(Math.round(to * e));
      if (p < 1) requestAnimationFrame(tick);
    })(t0);
  }
  function renderStats() {
    /* readiness: one ring segment per automated check */
    var counts = { pass: 0, warn: 0, fail: 0, skipped: 0 };
    autoChecks.forEach(function (c) { counts[c.status]++; });
    var order = ['pass', 'warn', 'fail', 'skipped'];
    var sorted = autoChecks.slice().sort(function (a, b) { return order.indexOf(a.status) - order.indexOf(b.status); });
    var R0 = 40, C = 2 * Math.PI * R0, gap = autoChecks.length > 1 ? 7 : 0, segLen = autoChecks.length ? C / autoChecks.length : C;
    var ring = s('svg', { class: 'ring', viewBox: '0 0 100 100', role: 'img', 'aria-label': counts.pass + ' of ' + autoChecks.length + ' automated checks passed. Readiness score ' + R.score + ' of 100.' },
      s('circle', { class: 'track', cx: 50, cy: 50, r: R0 }));
    sorted.forEach(function (c, i) {
      var seg = s('circle', { class: 'seg s-' + c.status, cx: 50, cy: 50, r: R0, 'stroke-dasharray': Math.max(segLen - gap, 1.5) + ' ' + (C - Math.max(segLen - gap, 1.5)), 'stroke-dashoffset': -(i * segLen) + C / 4 });
      seg.appendChild(s('title', {})).textContent = c.label + ': ' + STATUS_LABEL[c.status];
      ring.appendChild(seg);
    });
    var num = s('text', { class: 'num', x: 50, y: 52, 'text-anchor': 'middle' }); num.textContent = String(R.score);
    var sub = s('text', { class: 'sub', x: 50, y: 66, 'text-anchor': 'middle' }); sub.textContent = 'of 100';
    ring.append(num, sub);
    var passEl = h('b');
    $('stat-checks').append(
      h('div', { class: 'stat-top' }, h('h2', null, ic('list-checks'), 'Readiness'), h('span', null, passEl, ' of ' + autoChecks.length + ' pass')),
      h('div', { class: 'ring-wrap' }, ring,
        h('div', { class: 'ring-facts' },
          order.filter(function (k) { return counts[k]; }).map(function (k) { return h('span', { class: 'dotkey s-' + k }, h('i'), h('em', { text: STATUS_LABEL[k] }), h('b', { text: String(counts[k]) })); }),
          manualChecks.length ? h('span', { class: 'dotkey s-manual' }, h('i'), h('em', { text: 'Manual' }), h('b', { text: String(manualChecks.length) })) : null)));
    countUp(passEl, counts.pass);

    /* where the exposure lives: tracked files, history, both, or the project itself */
    var buckets = { files: 0, both: 0, hist: 0, proj: 0 };
    R.findings.forEach(function (f) {
      if (f.category === 'history') buckets.hist++;
      else if (f.inHistory) buckets.both++;
      else if (f.locations.length) buckets.files++;
      else buckets.proj++;
    });
    var keys = [['files', 'In tracked files'], ['both', 'Files and history'], ['hist', 'History only'], ['proj', 'Project setup']];
    var bar = h('div', { class: 'where-bar', role: 'img', 'aria-label': keys.map(function (k) { return k[1] + ': ' + buckets[k[0]]; }).join(', ') });
    keys.forEach(function (k) { if (!buckets[k[0]]) return; var i = h('i', { class: 'w-' + k[0] }); i.style.flexGrow = String(buckets[k[0]]); bar.append(i); });
    if (!R.findings.length) { var none = h('i', { class: 'w-files' }); none.style.flexGrow = '1'; none.style.opacity = '.25'; bar.append(none); }
    $('stat-sev').append(
      h('div', { class: 'stat-top' }, h('h2', null, ic('layers'), 'Where it lives'), h('span', { text: plural(R.findings.length, 'finding') })),
      bar,
      h('div', { class: 'where-key' }, keys.map(function (k) { return h('span', null, h('em', null, h('i', { class: 'w-' + k[0] }), k[1]), h('b', { text: String(buckets[k[0]]) })); })));
    if (!reduceMotion && bar.animate) bar.animate([{ transform: 'scaleX(.2)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.2,.8,.2,1)' });

    /* coverage */
    var w = R.coverage.worktree, hi = R.coverage.history, gl = R.coverage.gitleaks || {};
    var cells = [[w.files, 'files'], [hi.enabled ? hi.commitsScanned : 0, 'commits'], [hi.enabled ? hi.refs : 0, hi.refs === 1 ? 'ref' : 'refs']];
    var grid = h('div', { class: 'cov-grid' });
    cells.forEach(function (c) { var b = h('b'); grid.append(h('div', null, b, h('span', { text: c[1] }))); countUp(b, c[0]); });
    $('stat-cov').append(
      h('div', { class: 'stat-top' }, h('h2', null, ic('scan-search'), 'Scanned'), h('span', { text: (R.durationMs / 1000).toFixed(1) + ' s' })),
      grid,
      h('p', { class: 'cov-note' }, ic('check'), 'Read-only and offline' + (gl.ran ? ', Gitleaks ' + gl.version : gl.mode === 'off' ? ', Gitleaks off' : '')));
  }

  /* ---------- exposure scope: category sectors, severity rings ---------- */
  var RING = { critical: 54, high: 86, medium: 115, low: 141, info: 163 };
  var nodes = {}, sectors = {}, catBtns = {};
  var scopeEl = $('scope');
  function polar(r, deg) { var a = deg * Math.PI / 180; return [200 + r * Math.cos(a), 200 + r * Math.sin(a)]; }
  function arcPath(r0, r1, a0, a1) {
    var p0 = polar(r1, a0), p1 = polar(r1, a1), p2 = polar(r0, a1), p3 = polar(r0, a0);
    return 'M' + p0 + 'A' + r1 + ' ' + r1 + ' 0 0 1 ' + p1 + 'L' + p2 + 'A' + r0 + ' ' + r0 + ' 0 0 0 ' + p3 + 'Z';
  }
  function renderScope() {
    var svg = s('svg', { class: 'grid', viewBox: '0 0 400 400', 'aria-hidden': 'true' },
      s('defs', {}, s('radialGradient', { id: 'core-g' }, s('stop', { offset: '0', class: 'hs0' }), s('stop', { offset: '1', class: 'hs1' }))));
    CATS.forEach(function (cat, i) {
      var mid = -90 + i * 60;
      sectors[cat] = s('path', { class: 'sector', d: arcPath(30, 178, mid - 30, mid + 30) });
      svg.appendChild(sectors[cat]);
    });
    svg.appendChild(s('circle', { class: 'halo', cx: 200, cy: 200, r: 74 }));
    [70, 100, 128, 152, 176].forEach(function (r, i) { svg.appendChild(s('circle', { class: 'ring-l' + (i === 0 ? ' r0' : ''), cx: 200, cy: 200, r: r })); });
    CATS.forEach(function (cat, i) { var a = -120 + i * 60, p0 = polar(30, a), p1 = polar(176, a); svg.appendChild(s('line', { class: 'spoke', x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1] })); });
    svg.appendChild(s('circle', { class: 'core', cx: 200, cy: 200, r: 22 }));
    svg.appendChild(s('circle', { class: 'core-dot', cx: 200, cy: 200, r: 5 }));
    scopeEl.append(svg, h('div', { class: 'sweep' }));

    CATS.forEach(function (cat, i) {
      var mid = -90 + i * 60;
      var items = R.findings.filter(function (f) { return f.category === cat; });
      SEV.forEach(function (sev) {
        var ring = items.filter(function (f) { return f.severity === sev; });
        var step = Math.min(50 / Math.max(ring.length, 1), 13);
        ring.forEach(function (f, j) {
          var a = mid + (j - (ring.length - 1) / 2) * step;
          var r = RING[sev] + (ring.length > 3 ? (j % 2 ? 6 : -6) : 0);
          var p = polar(r, a);
          var b = h('button', { type: 'button', class: 'node c-' + f.severity + (f.inHistory || f.category === 'history' ? ' hist' : ''), 'data-id': f.id,
            'aria-label': SEV_LABEL[f.severity] + ': ' + f.title + (f.locations.length ? ', ' + locText(f.locations[0]) : ''),
            onclick: function () { openFinding(f.id); },
            onpointerenter: function () { readout(f); }, onfocus: function () { readout(f); },
            onpointerleave: function () { readout(null); }, onblur: function () { readout(null); } });
          b.style.left = (p[0] / 4) + '%';
          b.style.top = (p[1] / 4) + '%';
          b.dataset.a = String(((a + 90) % 360 + 360) % 360);
          nodes[f.id] = b;
          scopeEl.append(b);
        });
      });
      var lp = polar(190, mid);
      var btn = h('button', { type: 'button', class: 'cat' + (items.length ? '' : ' clear'), 'aria-pressed': 'false', title: R.categories[cat].blurb,
        'aria-label': R.categories[cat].label + ': ' + plural(items.length, 'finding') + '. Filter by this category.',
        onclick: function () { setFilter(state.sev, state.cat === cat ? null : cat); } },
        ic(items.length ? CAT_ICON[cat] : 'check'), CAT_SHORT[cat], h('b', { text: String(items.length) }));
      btn.style.left = (Math.min(Math.max(lp[0], 62), 338) / 4) + '%';
      btn.style.top = (lp[1] / 4) + '%';
      catBtns[cat] = btn;
      scopeEl.append(btn);
    });
    var card = scopeEl.parentElement;
    card.append(h('div', { class: 'readout', id: 'readout', 'aria-hidden': 'true' }));
    readout(null);
    if (!R.findings.length) $('scope-hint').textContent = 'Every sector came back clear.';
  }
  function readout(f) {
    var el = $('readout');
    if (!el) return;
    el.textContent = '';
    if (!f) { el.append(R.findings.length ? 'Point at a finding to preview it, select it to open.' : 'No findings in any sector.'); return; }
    el.append(h('span', { class: 'sev-dot c-' + f.severity }), h('b', { text: f.title }), f.locations.length ? h('code', { text: locText(f.locations[0]), translate: 'no' }) : null);
  }
  function introScope() {
    var list = Object.keys(nodes).map(function (k) { return nodes[k]; });
    if (reduceMotion || !list.length) return;
    scopeEl.classList.add('sweeping');
    list.forEach(function (b) { b.style.animationDelay = (120 + Number(b.dataset.a) / 360 * 1450) + 'ms'; b.classList.add('pop'); });
    setTimeout(function () { scopeEl.classList.remove('sweeping'); list.forEach(function (b) { b.classList.remove('pop'); b.style.animationDelay = ''; }); }, 2600);
  }
  function syncScope(shown) {
    var visible = {};
    shown.forEach(function (f) { visible[f.id] = 1; });
    var filtered = shown.length !== R.findings.length;
    Object.keys(nodes).forEach(function (id) {
      var b = nodes[id];
      b.classList.toggle('dim', filtered && !visible[id]);
      b.classList.toggle('reviewed', !!reviewed[id]);
      b.setAttribute('aria-current', state.sel === id ? 'true' : 'false');
    });
    CATS.forEach(function (cat) {
      catBtns[cat].setAttribute('aria-pressed', state.cat === cat ? 'true' : 'false');
      sectors[cat].classList.toggle('on', state.cat === cat);
    });
  }

  function renderLegend() {
    var box = $('legend');
    box.textContent = '';
    SEV.forEach(function (sev) {
      var c = R.counts[sev];
      box.append(h('button', { type: 'button', class: 'sevbtn c-' + sev, 'aria-pressed': state.sev === sev ? 'true' : 'false', disabled: c ? null : true,
        onclick: function () { setFilter(state.sev === sev ? null : sev, state.cat); } },
        h('span', { class: 'ic', html: GLYPH[sev] }), SEV_LABEL[sev], h('b', { text: String(c) })));
    });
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
    update(true);
    var row = document.querySelector('#list .row[data-id="' + id + '"]');
    if (row) {
      row.focus({ preventScroll: true });
      (wide.matches ? $('main') : row).scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  /* ---------- tabs ---------- */
  var TABS = [['findings', 'Findings', 'layers', String(R.findings.length)], ['checklist', 'Checklist', 'list-checks', autoChecks.filter(function (c) { return c.status === 'pass'; }).length + '/' + autoChecks.length], ['coverage', 'Coverage', 'scan-search', null]];
  var ink = $('tab-ink');
  function renderTabs() {
    var tl = $('tabs');
    TABS.forEach(function (t, i) {
      tl.append(h('button', { type: 'button', role: 'tab', id: 'tab-' + t[0], class: 'tab', 'aria-controls': 'panel-' + t[0], 'aria-selected': state.tab === t[0] ? 'true' : 'false', tabindex: state.tab === t[0] ? '0' : '-1',
        onclick: function () { if (state.tab !== t[0]) transition(function () { setTab(t[0]); }); writeHash(); },
        onkeydown: function (e) {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          var next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0];
          setTab(next); writeHash(); $('tab-' + next).focus();
        } }, ic(t[2]), t[1], t[3] != null ? h('span', { class: 'n', text: t[3] }) : null));
    });
  }
  function moveInk() {
    var b = $('tab-' + state.tab);
    if (!b || !b.offsetWidth) return;
    ink.style.width = b.offsetWidth + 'px';
    ink.style.transform = 'translateX(' + b.offsetLeft + 'px)';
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
    moveInk();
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
    function chip(label, clear) { chips.push(h('button', { type: 'button', class: 'chip', 'aria-label': 'Remove filter: ' + label, onclick: function () { clear(); update(); } }, label, ic('x'))); }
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
        ? h('div', { class: 'empty filtered' }, ic('file-search'), h('h3', { text: 'No findings match these filters' }), h('p', { text: 'Remove a filter or clear them all to see every finding.' }), h('button', { type: 'button', class: 'btn', onclick: clearAll }, 'Clear filters'))
        : h('div', { class: 'empty' }, ic('shield-check'), h('h3', { text: 'Nothing to fix' }),
          h('p', { text: 'Prepublic checked every tracked file and the full local history and found nothing to flag. ' + (manualChecks.length ? plural(manualChecks.length, 'manual step') + (manualChecks.length === 1 ? ' is' : ' are') + ' still yours to confirm before you publish.' : 'Review the coverage notes before you publish.') }),
          h('button', { type: 'button', class: 'btn', onclick: function () { setTab('checklist'); writeHash(); } }, ic('list-checks'), 'Open the checklist')));
      return;
    }
    CATS.forEach(function (cat) {
      var items = shown.filter(function (f) { return f.category === cat; });
      if (!items.length) return;
      var ul = h('ul', { class: 'rows' });
      items.forEach(function (f) { ul.append(renderRow(f)); });
      list.append(h('section', { class: 'group', 'aria-label': R.categories[cat].label }, h('h3', null, ic(CAT_ICON[cat]), R.categories[cat].label, h('b', { text: String(items.length) })), ul));
    });
  }

  function renderRow(f) {
    var where = f.locations.length ? locText(f.locations[0]) + (f.totalLocations > 1 ? '  +' + (f.totalLocations - 1) : '') : R.categories[f.category].label;
    var selected = state.sel === f.id;
    var flags = [];
    if (f.inHistory) flags.push(h('span', { class: 'flag hot' }, ic('history'), 'In history'));
    if (f.confirmedBy) flags.push(h('span', { class: 'flag ok' }, ic('check'), 'Gitleaks agrees'));
    if (f.source === 'gitleaks') flags.push(h('span', { class: 'flag', text: 'Gitleaks' }));
    var btn = h('button', { type: 'button', class: 'row c-' + f.severity + (reviewed[f.id] ? ' is-reviewed' : ''), 'data-id': f.id,
      'aria-current': selected ? 'true' : 'false', 'aria-expanded': wide.matches ? null : (selected ? 'true' : 'false'),
      onclick: function () { select(state.sel === f.id && !wide.matches ? null : f.id, true); },
      onkeydown: rowKeys },
      h('span', { class: 'sev-pill c-' + f.severity, title: SEV_LABEL[f.severity], html: GLYPH[f.severity] }),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title', text: f.title }), h('span', { class: 'row-where', text: where, translate: 'no' }), h('span', { class: 'sr-only', text: ', ' + SEV_LABEL[f.severity] + (reviewed[f.id] ? ', reviewed' : '') })),
      h('span', { class: 'row-side' }, flags, reviewed[f.id] ? ic('circle-check', 'done') : null));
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
    var shown = R.findings.filter(matches);
    renderList(shown);
    renderSide(true);
    syncScope(shown);
    if (fromClick && id) {
      var row = document.querySelector('#list .row[data-id="' + id + '"]');
      if (row) row.focus({ preventScroll: true });
    }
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
        h('span', { class: 'badge sev c-' + f.severity }, h('span', { class: 'ic', html: GLYPH[f.severity] }), SEV_LABEL[f.severity]),
        h('span', { class: 'badge' }, ic(CAT_ICON[f.category]), cat.label),
        f.confidence !== 'high' ? h('span', { class: 'badge', text: f.confidence === 'medium' ? 'Medium confidence' : 'Low confidence' }) : null,
        f.inHistory ? h('span', { class: 'badge hot' }, ic('history'), 'Also in Git history') : null,
        f.confirmedBy ? h('span', { class: 'badge ok' }, ic('check'), 'Confirmed by Gitleaks') : null),
      h('h2', { id: 'dt-' + f.id, text: f.title }),
      h('p', { class: 'd-summary', text: f.summary })));

    if (f.evidence.length) {
      d.append(h('section', null, h('h3', null, ic('eye-off'), 'Evidence'),
        h('div', { class: 'term' },
          h('div', { class: 'term-bar' }, h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', { text: f.locations.length ? locText(f.locations[0]) : 'evidence', translate: 'no' }), h('span', { class: 'r', text: 'values redacted' })),
          h('pre', { class: 'evidence', translate: 'no' }, f.evidence.map(function (e, i) { return [evidence(e), i < f.evidence.length - 1 ? '\n' : '']; })))));
    }
    if (f.actions.length) d.append(h('section', null, h('h3', null, ic('shield-check'), 'How to fix it'), h('ol', { class: 'steps' }, f.actions.map(function (a) { return h('li', null, h('span', null, rich(a))); }))));
    if (f.commands.length) {
      var cmd = f.commands.join('\n');
      d.append(h('section', null, h('h3', null, ic('terminal'), f.commands.length > 1 ? 'Commands' : 'Command'),
        h('div', { class: 'term cmd' },
          h('div', { class: 'term-bar' }, h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', { text: 'shell' })),
          h('pre', { translate: 'no' }, f.commands.map(function (c, i) { return [h('span', { class: 'prompt', text: '$ ' }), c, i < f.commands.length - 1 ? '\n' : '']; })),
          h('button', { type: 'button', class: 'btn', onclick: function () { copy(cmd); } }, ic('copy'), 'Copy'))));
    }
    if (f.locations.length) {
      var hasLine = f.locations.some(function (l) { return l.line; });
      var hasCommit = f.locations.some(function (l) { return l.commit; });
      var hasNote = f.locations.some(function (l) { return l.note; });
      var shownLocs = f.locations.slice(0, 12);
      d.append(h('section', null, h('h3', null, ic('file-text'), 'Where'),
        h('table', { class: 'locs' },
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Path' }), hasLine ? h('th', { scope: 'col', text: 'Line' }) : null, hasCommit ? h('th', { scope: 'col', text: 'Commit' }) : null, hasNote ? h('th', { scope: 'col', text: 'Note' }) : null)),
          h('tbody', null, shownLocs.map(function (l) {
            return h('tr', null, h('td', { text: l.path, translate: 'no' }), hasLine ? h('td', { class: 'n', text: l.line ? String(l.line) : '' }) : null,
              hasCommit ? h('td', { class: 'n', text: l.commit || '' }) : null, hasNote ? h('td', { class: 'n', text: l.note || '' }) : null);
          }))),
        f.totalLocations > shownLocs.length ? h('p', { class: 'locs-more', text: n(f.totalLocations - shownLocs.length) + ' more in the JSON export.' }) : null));
    }
    if (f.why) d.append(h('section', null, h('h3', null, ic('circle-alert'), 'Why it matters'), h('p', { class: 'why' }, rich(f.why))));
    if (f.references.length) {
      d.append(h('section', null, h('h3', null, ic('external-link'), 'Learn more'), h('div', { class: 'refs' }, f.references.map(function (r) {
        return h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer' }, r.label, ic('external-link'));
      }))));
    }
    var rb = h('button', { type: 'button', class: 'btn review-btn', 'aria-pressed': reviewed[f.id] ? 'true' : 'false', onclick: function () {
      if (reviewed[f.id]) delete reviewed[f.id]; else reviewed[f.id] = 1;
      save(reviewKey, reviewed);
      rb.setAttribute('aria-pressed', reviewed[f.id] ? 'true' : 'false');
      rb.lastChild.textContent = reviewed[f.id] ? 'Reviewed' : 'Mark as reviewed';
      toast(reviewed[f.id] ? 'Marked as reviewed' : 'Marked as not reviewed');
      var shown = R.findings.filter(matches);
      renderList(shown); renderFilters(shown); syncScope(shown);
    } }, ic('check'), h('span', { text: reviewed[f.id] ? 'Reviewed' : 'Mark as reviewed' }));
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
    function list(items) {
      return h('ul', { class: 'checks' }, items.map(function (c) {
        var related = c.related && c.related.length;
        return h('li', null,
          ic(STATUS_ICON[c.status], 's-' + c.status),
          h('div', null, h('span', { class: 'lbl', text: c.label }), h('span', { class: 'det', text: c.detail || '' }),
            related ? h('button', { type: 'button', class: 'linkbtn', onclick: function () { showIds(c.related, c.label); } }, 'Show ' + plural(c.related.length, 'finding')) : null),
          h('span', { class: 'stw s-' + c.status, text: STATUS_LABEL[c.status] }));
      }));
    }
    $('panel-checklist').append(h('div', { class: 'cols2' },
      h('section', { class: 'card panel-card' }, h('h2', null, ic('scan-search'), 'Automated checks'), h('p', { text: 'What Prepublic verified in this scan.' }), list(autoChecks)),
      h('section', { class: 'card panel-card' }, h('h2', null, ic('user-check'), 'Before you publish'), h('p', { text: 'Steps no scanner can take for you.' }), list(manualChecks))));
  }

  function renderCoverage() {
    var w = R.coverage.worktree, hi = R.coverage.history, gl = R.coverage.gitleaks || {};
    var facts = [
      ['Tracked files', n(w.files) + ' inspected, ' + n(w.textFiles) + ' content-scanned (' + bytes(w.bytes) + ')'],
      ['Skipped content', n(w.binary) + ' binary, ' + n(w.skippedLarge) + ' over ' + Math.round(w.maxFileBytes / 1048576) + ' MB' + (w.symlinks ? ', ' + plural(w.symlinks, 'symlink') : '')],
      ['Untracked files', plural(w.untracked, 'file') + ' checked by name only'],
      ['Git history', hi.enabled ? n(hi.commitsScanned) + ' of ' + plural(hi.commits, 'commit') + ' on ' + plural(hi.refs, 'ref') + ', ' + bytes(hi.patchBytes) + ' of patches' + (hi.truncated ? ' (stopped early)' : '') : 'Not scanned'],
      ['Secret engines', 'Built-in rules' + (gl.ran ? ' and Gitleaks ' + gl.version : '; Gitleaks ' + (gl.mode === 'off' ? 'disabled' : (gl.error || 'did not run')))],
      ['Suppressions', R.suppressed.config ? R.suppressed.config + ': ' + plural(R.suppressed.paths, 'path') + ', ' + plural(R.suppressed.rules, 'finding') : 'None'],
      ['Duration', (R.durationMs / 1000).toFixed(1) + ' s, read-only, offline'],
    ];
    var dl = h('dl', { class: 'facts' });
    facts.forEach(function (f) { dl.append(h('dt', { text: f[0] }), h('dd', { text: f[1] })); });
    $('panel-coverage').append(h('div', { class: 'cols2' },
      h('section', { class: 'card panel-card' }, h('h2', null, ic('scan-search'), 'What was scanned'), h('p', { text: 'Everything ran on this machine. Nothing was sent anywhere.' }), dl),
      h('section', { class: 'card panel-card' }, h('h2', null, ic('circle-alert'), 'Limitations'), h('p', { text: 'A clean result is not a guarantee. Keep these in mind.' }), h('ul', { class: 'limits' }, R.limitations.map(function (l) { return h('li', null, ic('circle-alert'), h('span', { text: l })); })))));
  }

  function renderFooter() {
    var mark = document.querySelector('.brand .mark').cloneNode(true);
    mark.querySelector('defs').remove();
    $('foot').append(mark,
      h('span', { text: 'Prepublic ' + R.tool.version + '. Generated locally; this page makes no network requests.' }),
      h('span', { text: 'Secret values are never included. Personal paths and emails are masked.' }));
  }

  /* ---------- updates ---------- */
  function update(animate) {
    var shown = R.findings.filter(matches);
    if (wide.matches && (!state.sel || !shown.some(function (f) { return f.id === state.sel; }))) state.sel = shown.length ? shown[0].id : null;
    writeHash();
    renderLegend();
    renderFilters(shown);
    renderList(shown);
    renderSide(!!animate);
    syncScope(shown);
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

  /* Print: light theme, every finding expanded. */
  var printTheme = null;
  window.addEventListener('beforeprint', function () {
    printTheme = theme; applyTheme('light');
    var list = $('list');
    list.textContent = '';
    CATS.forEach(function (cat) {
      var items = R.findings.filter(function (f) { return f.category === cat; });
      if (!items.length) return;
      list.append(h('section', { class: 'group' }, h('h3', null, ic(CAT_ICON[cat]), R.categories[cat].label, h('b', { text: String(items.length) })), items.map(renderDetail)));
    });
  });
  window.addEventListener('afterprint', function () { if (printTheme) applyTheme(printTheme); update(); });

  /* ---------- pointer light on cards (fine pointers only) ---------- */
  if (finePointer && !reduceMotion) {
    document.querySelectorAll('.hero .card').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        card.style.setProperty('--my', (e.clientY - r.top) + 'px');
        card.classList.add('lit');
      });
      card.addEventListener('pointerleave', function () { card.classList.remove('lit'); });
    });
  }

  /* ---------- global keys ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
      e.preventDefault(); setTab('findings'); $('q').focus();
    }
  });
  var q = $('q');
  q.value = state.q;
  var qTimer;
  q.addEventListener('input', function () { clearTimeout(qTimer); qTimer = setTimeout(function () { state.q = q.value.trim(); if (state.tab !== 'findings') setTab('findings'); update(); }, 80); });
  q.addEventListener('keydown', function (e) { if (e.key === 'Escape' && q.value) { q.value = ''; state.q = ''; update(); } });
  $('hide-reviewed').addEventListener('change', function (e) { state.hide = e.target.checked; update(); });
  wide.addEventListener('change', function () { update(); });
  window.addEventListener('resize', moveInk);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(moveInk);

  /* ---------- boot ---------- */
  renderHeader();
  renderVerdict();
  renderStats();
  renderScope();
  renderTabs();
  renderChecklist();
  renderCoverage();
  renderFooter();
  setTab(state.tab);
  if (!wide.matches && state.sel && !byId(state.sel)) state.sel = null;
  update();
  introScope();
})();
