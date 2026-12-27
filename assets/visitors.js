/* The owner's visitor page (visitors.html). The numbers come from /api/admin/visits, which answers admins only. */
(() => {
  'use strict';
  const box = document.querySelector('[data-visitors]'); if (!box) return;
  const $ = s => box.querySelector(s), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const n0 = v => Number(v).toLocaleString('en-US'), day = (d, o) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, o));
  const say = (t, link) => { $('[data-v-body]').hidden = true; const p = $('[data-v-say]'); p.hidden = false; p.textContent = t; if (link) { const a = el('a', 'pill', 'Sign in'); a.href = 'community.html#/login'; p.append(' ', a); } };
  const NAMES = { home: 'Home page', other: 'Other or not found', 'child-safety': 'Child safety', 'motd-maker': 'MOTD maker', faq: 'FAQ', direct: 'Typed the address, a saved link or an app', '??': 'Unknown', T1: 'Tor network' };
  const nice = k => NAMES[k] || (k[0].toUpperCase() + k.slice(1)).replace(/-/g, ' ');
  let land = null; try { land = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { /* the two letters stay */ }
  const country = k => { if (NAMES[k]) return NAMES[k]; try { return (land && land.of(k)) || k; } catch (e) { return k; } };
  function list(sel, rows, name, none) {
    const ol = $(sel), top = Math.max(1, ...rows.map(r => r.n)); ol.textContent = '';
    if (!rows.length) { ol.append(el('li', 'v-none', none)); return; }
    rows.forEach(r => { const li = el('li'), bar = el('i'); bar.style.width = Math.max(1, r.n / top * 100) + '%'; li.append(el('span', '', name(r.k)), el('b', '', n0(r.n)), bar); ol.append(li); });
  }
  function chart(days) {
    const c = $('[data-v-chart]'), tip = $('[data-v-tip]'), top = Math.max(...days.map(d => d.views)), rest = 'Move over or press a bar to see one day.';
    c.textContent = ''; tip.textContent = rest; $('[data-v-max]').textContent = top ? 'Busiest day: ' + n0(top) + ' pages' : '';
    days.forEach(d => {
      const b = el('button', 'v-bar'); b.type = 'button'; const text = day(d.day, { weekday: 'short', month: 'short', day: 'numeric' }) + ': ' + n0(d.views) + (d.views === 1 ? ' page' : ' pages') + ' opened, ' + n0(d.visits) + (d.visits === 1 ? ' visit' : ' visits');
      b.setAttribute('aria-label', text); const i = el('i'); i.style.height = (top ? d.views / top * 100 : 0) + '%'; if (d.views) i.style.minHeight = '2px'; b.append(i);
      ['pointerenter', 'focus', 'click'].forEach(k => b.addEventListener(k, () => { tip.textContent = text; })); c.append(b);
    });
    c.onpointerleave = () => { tip.textContent = rest; };
    $('[data-v-from]').textContent = day(days[0].day, { month: 'short', day: 'numeric' }); $('[data-v-to]').textContent = 'Today';
    const tb = $('tbody'); tb.textContent = '';
    days.slice().reverse().forEach(d => { const tr = el('tr'); tr.append(el('td', '', day(d.day, { month: 'short', day: 'numeric', year: 'numeric' })), el('td', '', n0(d.views)), el('td', '', n0(d.visits))); tb.append(tr); });
  }
  let run = 0;
  async function load(days) {
    const me = ++run;
    try {
      const d = await window.WC.api('/admin/visits?days=' + days); if (me !== run) return;
      const sum = k => d.days.reduce((s, x) => s + x[k], 0), t = d.days[d.days.length - 1];
      $('[data-v-views]').textContent = n0(sum('views')); $('[data-v-visits]').textContent = n0(sum('visits')); $('[data-v-today]').textContent = n0(t.views);
      chart(d.days); list('[data-v-pages]', d.pages, nice, 'No visits yet.'); list('[data-v-sites]', d.from_sites, k => k === 'other' ? 'Other websites' : NAMES[k] || k, 'No visits yet.'); list('[data-v-lands]', d.lands, country, 'No visits yet.');
      const part = d.today.rows / 100000 * 100;
      $('[data-v-limit]').textContent = 'The counter used ' + (part && part < .1 ? 'less than 0.1' : part.toFixed(1)) + '% of today’s free database writes. ' + (d.today.rows >= d.today.stop ? 'It has stopped for today, so sign-in, forum and chat keep the rest. It starts again at midnight UTC.' : 'It stops by itself at ' + Math.round(d.today.stop / 1000) + '%.') + (t.views >= d.today.all ? ' Today is so busy that it counts one page in 20 and multiplies by 20.' : '');
      $('[data-v-say]').hidden = true; $('[data-v-body]').hidden = false;
    } catch (e) { if (me === run) say(e.status === 401 ? 'Sign in with the owner account to see the visitors.' : e.status === 403 ? 'This page is only for the owner of Welloby.' : 'The numbers did not load. Try again in a minute.', e.status === 401); }
  }
  const bs = [...box.querySelectorAll('.seg button')], pick = () => load(+bs.find(b => b.getAttribute('aria-pressed') === 'true').value);
  bs.forEach(b => b.addEventListener('click', () => { bs.forEach(x => x.setAttribute('aria-pressed', String(x === b))); pick(); }));
  const start = async () => { if (!window.WC) { say('The numbers did not load. Try again in a minute.'); return; } await window.WC.ready; pick(); };
  if (document.readyState === 'complete') start(); else addEventListener('load', start);
})();
