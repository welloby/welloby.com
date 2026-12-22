/* Games and tools pages: the Nether calculator, sharing a result, today's round of Spawn Guessr and the leaderboards.
   window.WPlay is used by survive.js and dive.js. The leaderboards talk to the community service (window.WC from
   community-core.js); a board stays hidden until that service answers, so nothing shows before it exists. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const P = window.WPlay = {};
  const say = msg => { const t = $('.toast'); if (!t) return; t.textContent = msg; t.dataset.show = '1'; clearTimeout(say.t); say.t = setTimeout(() => { t.dataset.show = '0'; }, 2600); };
  P.say = say;
  P.today = () => new Date().toISOString().slice(0, 10);   // the day changes at 00:00 UTC for everyone
  P.rng = seed => { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); let s = h >>> 0; return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  P.share = async text => {
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }); return true; } } catch (e) { return false; }
    try { await navigator.clipboard.writeText(text); say('Copied. Paste it anywhere.'); return true; } catch (e) { say('Could not copy. ' + text); return false; }
  };
  P.best = (key, v, lower) => { let b = null; try { b = JSON.parse(localStorage.getItem(key)); } catch (e) {} if (v != null && (b == null || (lower ? v < b : v > b))) { b = v; try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} } return b; };

  /* ---------- leaderboards ---------- */
  const SCORES = false;   // the scores service is not live yet: no board, no calls. Set to true together with the API release.
  const boards = SCORES ? $$('[data-board]') : [], fmt = (v, unit) => unit === 'seconds' ? (v / 1000).toFixed(1) + ' s' : Number(v).toLocaleString('en-US');
  const paint = async el => {
    const wc = window.WC; if (!wc || !wc.api) return;
    const period = ($('[data-board-period][aria-pressed="true"]', el) || {}).dataset.boardPeriod || 'day';
    try {
      const d = await wc.api('/scores?game=' + encodeURIComponent(el.dataset.board) + '&period=' + period + (period === 'day' ? '&day=' + P.today() : ''));
      if (!d || !Array.isArray(d.rows)) return;
      const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      $('[data-board-rows]', el).innerHTML = d.rows.length ? d.rows.map(r => '<li><span>' + esc(r.name) + '</span><b>' + fmt(r.score, el.dataset.unit) + '</b></li>').join('') : '<li><span>Nobody yet. Be the first.</span><b></b></li>';
      const me = wc.me && wc.me();
      $('[data-board-me]', el).innerHTML = me ? (d.me ? 'You: place ' + d.me.rank + ', ' + fmt(d.me.score, el.dataset.unit) + '.' : 'Play while signed in and your result lands here.') : '<a href="community.html#/login">Sign in</a> to put your result on the board.';
      el.hidden = false;
    } catch (e) { /* the scores service is not there (yet): the board stays hidden */ }
  };
  boards.forEach(el => { $$('[data-board-period]', el).forEach(b => b.addEventListener('click', () => { $$('[data-board-period]', el).forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); paint(el); })); });
  const paintAll = () => boards.forEach(paint);
  if (boards.length) addEventListener('load', () => { const wc = window.WC; if (wc && wc.ready && wc.ready.then) wc.ready.then(paintAll, paintAll); else paintAll(); });
  /* send a result; the service keeps a visitor's best. 'anon' = not signed in, 'off' = no service */
  P.submit = async (game, score, extra) => {
    const wc = window.WC; if (!wc || !wc.api) return 'off'; if (!wc.me || !wc.me()) return 'anon';
    if (!SCORES) return 'off';
    try { await wc.api('/scores', { method: 'POST', body: Object.assign({ game, score, day: P.today() }, extra || {}) }); boards.filter(b => b.dataset.board === game).forEach(paint); return 'ok'; } catch (e) { return 'off'; }
  };

  /* ---------- Nether portal calculator ---------- */
  const calc = $('[data-nether]');
  if (calc) {
    const f = k => $('[data-n="' + k + '"]', calc), sayEl = $('[data-n-say]', calc);
    const num = el => { const t = el.value.replace(/[,\s]/g, ''); const v = /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; el.classList.toggle('is-bad', el.value.trim() !== '' && isNaN(v)); return v; };
    const put = (el, v) => { el.value = isNaN(v) ? '' : String(v); el.classList.remove('is-bad'); };
    const fromOver = () => { put(f('nx'), Math.floor(num(f('ox')) / 8)); put(f('nz'), Math.floor(num(f('oz')) / 8)); put(f('ny'), num(f('oy'))); tell(); };
    const fromNether = () => { put(f('ox'), Math.floor(num(f('nx')) * 8)); put(f('oz'), Math.floor(num(f('nz')) * 8)); put(f('oy'), num(f('ny'))); tell(); };
    const tell = () => {
      const ox = num(f('ox')), oz = num(f('oz')), nx = num(f('nx')), nz = num(f('nz')), ny = num(f('ny'));
      if ([ox, oz, nx, nz].some(isNaN)) { sayEl.textContent = 'Type whole numbers, for example 800 and -1600.'; return; }
      const d = Math.round(Math.hypot(ox, oz)), dn = Math.round(Math.hypot(nx, nz));
      sayEl.textContent = 'Build the Nether portal at X ' + nx + ', Z ' + nz + '. From spawn (0, 0) that is ' + d.toLocaleString('en-US') + ' blocks in the Overworld or ' + dn.toLocaleString('en-US') + ' in the Nether.' + (!isNaN(ny) && (ny > 122 || ny < 5) ? ' Y ' + ny + ' does not fit in the Nether: use a height between 5 and 122 there.' : '');
    };
    ['ox', 'oy', 'oz'].forEach(k => f(k).addEventListener('input', fromOver)); ['nx', 'ny', 'nz'].forEach(k => f(k).addEventListener('input', fromNether));
    $$('[data-n-copy]', calc).forEach(b => b.addEventListener('click', () => { const s = b.dataset.nCopy; P.share([f(s + 'x').value, f(s + 'y').value, f(s + 'z').value].join(' ')); }));
    fromOver();
  }

  /* ---------- Spawn Guessr: today's round (the same five places for everyone, Normal, near spawn) ---------- */
  const daily = $('[data-daily]');
  if (daily) {
    const KEY = 'welloby.guessr.daily', note = $('[data-daily-note]'), res = $('[data-daily-res]'); let on = false;
    const done = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); return d && d.day === P.today() ? d : null; } catch (e) { return null; } };
    const text = d => 'Spawn Guessr ' + d.day + ': ' + d.total.toLocaleString('en-US') + ' / 5,000 on the real Welloby map. welloby.com/spawn-guessr';
    const show = () => { const d = done(); if (!d) { note.textContent = 'Five places, the same for everyone today.'; return; } note.textContent = 'Today: ' + d.total.toLocaleString('en-US') + ' / 5,000. A new round starts at 00:00 UTC.'; daily.textContent = 'Share today\u2019s score'; };
    daily.addEventListener('click', () => {
      const d = done(); if (d) { P.share(text(d)); return; }
      const diff = $('[data-gs-diff]'), area = $('[data-gs-area="inner"]');
      if (diff && diff.value !== '1') { diff.value = '1'; diff.dispatchEvent(new Event('input', { bubbles: true })); diff.dispatchEvent(new Event('change', { bubbles: true })); }
      if (area && area.getAttribute('aria-pressed') !== 'true') area.click();
      on = true; let r = null; window.WELLOBY_PICK_RESET = () => { r = P.rng('guessr ' + P.today()); }; window.WELLOBY_PICK = () => r();
      const go = $('[data-gs-start]') || $('[data-gs-over] button'); $('#play').scrollIntoView({ block: 'start' });
      if (go) go.click(); else say('The map is still loading. Press Play on the map when it is ready.');
    });
    document.addEventListener('welloby:guessr-done', e => {
      const was = on; on = false; window.WELLOBY_PICK = window.WELLOBY_PICK_RESET = null; if (!was || done()) return;
      const g = e.detail || {}; if (g.diff !== 1 || g.area !== 'inner') return;
      const d = { day: P.today(), total: g.total }; try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (err) {}
      res.hidden = false; res.textContent = 'Today: ' + g.total.toLocaleString('en-US') + ' / 5,000'; show(); P.submit('guessr-daily', g.total);
    });
    show();
    /* the live game offers its other game on the same page; here that game has its own page */
    document.addEventListener('click', e => { if (e.target.closest('[data-gs-elytra]')) { e.stopPropagation(); location.href = 'elytra-dive.html'; } }, true);
  }
})();
