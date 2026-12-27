/* The tool pages: server status checker, MOTD maker, circle and sphere generator, stack and chest calculator.
   Each part starts only on its own page. Text from other people's servers is put on the page as text, never as markup. */
(() => {
  'use strict';
  const d = document, $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
  const n0 = v => Number(v).toLocaleString('en-US');
  const el = (t, c, x) => { const e = d.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const toast = t => { const e = $('.toast'); if (!e) return; e.textContent = t; e.dataset.show = '1'; clearTimeout(toast.t); toast.t = setTimeout(() => { e.dataset.show = '0'; }, 2600); };
  const copy = async t => { try { await navigator.clipboard.writeText(t); toast('Copied.'); } catch (e) { toast('Could not copy. Mark the text and copy it by hand.'); } };
  const bad = (e, on) => { e.classList.toggle('is-bad', !!on); if (on) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid'); };
  /* buttons where one of a row is chosen */
  const seg = (box, f) => { const bs = $$('button', box); bs.forEach(b => b.addEventListener('click', () => { bs.forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); f(b.value); })); };
  const picked = box => ($('button[aria-pressed="true"]', box) || {}).value;

  /* ---------- Minecraft's own colours and text codes ---------- */
  const COL = { 0: ['Black', '000000'], 1: ['Dark blue', '0000AA'], 2: ['Dark green', '00AA00'], 3: ['Dark aqua', '00AAAA'], 4: ['Dark red', 'AA0000'], 5: ['Dark purple', 'AA00AA'], 6: ['Gold', 'FFAA00'], 7: ['Gray', 'AAAAAA'],
    8: ['Dark gray', '555555'], 9: ['Blue', '5555FF'], a: ['Green', '55FF55'], b: ['Aqua', '55FFFF'], c: ['Red', 'FF5555'], d: ['Light purple', 'FF55FF'], e: ['Yellow', 'FFFF55'], f: ['White', 'FFFFFF'] };
  const TAGS = { 0: 'black', 1: 'dark_blue', 2: 'dark_green', 3: 'dark_aqua', 4: 'dark_red', 5: 'dark_purple', 6: 'gold', 7: 'gray', 8: 'dark_gray', 9: 'blue', a: 'green', b: 'aqua', c: 'red', d: 'light_purple', e: 'yellow', f: 'white' };
  const FMT = { l: 'bold', o: 'italic', n: 'underlined', m: 'strikethrough', k: 'obfuscated' };
  /* "§aHello §lyou" -> [{t, c:'55FF55', l:true}, ...]; §x§r§r§g§g§b§b is a free colour */
  function parse(raw) {
    const out = []; let st = { c: null }, t = '';
    const flush = () => { if (t) { out.push(Object.assign({ t }, st)); t = ''; } };
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] !== '\u00a7' || i + 1 >= raw.length) { t += raw[i]; continue; }
      const k = raw[++i].toLowerCase();
      if (k === 'x') { const m = /^(?:\u00a7([0-9a-f])){6}/i.exec(raw.slice(i + 1)); if (m) { flush(); st = { c: m[0].replace(/\u00a7/g, '').toUpperCase() }; i += 12; continue; } }
      if (COL[k]) { flush(); st = { c: COL[k][1] }; } else if (FMT[k]) { flush(); st = Object.assign({}, st, { [k]: true }); } else if (k === 'r') { flush(); st = { c: null }; }
    }
    flush(); return out;
  }
  function paint(box, raw) {
    box.textContent = '';
    parse(raw).forEach(p => {
      const s = el('span', (p.l ? 'mc-l ' : '') + (p.o ? 'mc-o ' : '') + (p.k ? 'mc-k ' : ''), p.t);
      if (p.c) s.style.color = '#' + p.c;
      const u = [p.n && 'underline', p.m && 'line-through'].filter(Boolean).join(' '); if (u) s.style.textDecoration = u;
      box.appendChild(s);
    });
  }

  /* ---------- 1. server status checker ---------- */
  const st = $('[data-status]');
  if (st) {
    const form = $('form', st), inp = $('input', st), box = $('[data-st-out]', st), kinds = $('[data-st-kind]', st), go = $('[data-st-go]', st);
    let run = 0;
    /* an address as people paste it -> {host, port} or null */
    const clean = v => {
      v = v.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[\/?#].*$/, '').replace(/\s*(?:port)?\s*[: ]\s*(\d{1,5})$/, ':$1').replace(/[.:]+$/, '');
      if (/^\[|:.*:/.test(v)) return { v6: true };
      if (/[^\x00-\x7f]/.test(v)) { try { const p = /:\d{1,5}$/.exec(v); v = new URL('http://' + v.replace(/:\d{1,5}$/, '')).hostname + (p ? p[0] : ''); } catch (e) { return null; } }   // münchen.de as computers write it
      const m = /^([a-z0-9](?:[a-z0-9._-]{0,251}[a-z0-9])?)(?::(\d{1,5}))?$/.exec(v);
      if (!m || !m[1].includes('.') || m[1].includes('..') || (m[2] && (+m[2] < 1 || +m[2] > 65535))) return null;
      return { host: m[1], port: m[2] || '' };
    };
    const home = h => (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h) && /^(?:127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(h)) || /\.(?:local|lan|home)$/.test(h);
    const ours = h => /(?:^|\.)welloby\.com$/.test(h);
    const line = (dl, k, v) => { const w = el('div'); w.appendChild(el('dt', '', k)); w.appendChild(el('dd', '', v)); dl.appendChild(w); };
    const say = (title, text) => { box.textContent = ''; box.dataset.s = 'bad'; box.appendChild(el('h2', 'st-h', title)); if (text) box.appendChild(el('p', '', text)); };
    const ask = (kind, a) => fetch('https://api.mcstatus.io/v2/status/' + kind + '/' + encodeURIComponent(a.host) + (a.port ? ':' + a.port : '') + (kind === 'java' ? '?query=false' : ''), { signal: AbortSignal.timeout ? AbortSignal.timeout(14000) : undefined })
      .then(r => { if (r.status === 429) throw new Error('slow'); if (!r.ok) throw new Error('bad'); return r.json(); });

    async function listed(a, kind, me) {   // is it on our own server list?
      const wrap = el('div', 'st-list'); box.appendChild(wrap);
      let hit = null, known = true;
      try {   // the list searches names and Java addresses, so a Bedrock address is looked for by its domain too; the port must fit as well
        const port = +a.port || (kind === 'java' ? 25565 : 19132), fits = s => kind === 'java' ? s.edition !== 'bedrock' && s.host === a.host && +s.port === port : !!s.bedrock && s.bedrock.host === a.host && +s.bedrock.port === port;
        for (const q of new Set([a.host, a.host.split('.').slice(-2).join('.')])) {
          const r = await fetch('https://welloby-community.pages.dev/api/servers?q=' + encodeURIComponent(q.slice(0, 40)));
          if (!r.ok) throw new Error('list');
          hit = ((await r.json()).servers || []).find(fits); if (hit || me !== run) break;
        }
      } catch (e) { known = false; }
      if (me !== run) return;
      if (!hit && !known) { wrap.remove(); return; }   // the list did not answer: say nothing rather than guess
      wrap.appendChild(el('p', '', hit ? hit.name + ' is on our server list.' : 'Is this your server? Put it on our server list. Listing is free.'));
      const b = el('a', 'pill pill-big', hit ? 'See its page and vote' : 'List it for free');
      b.href = hit ? 'servers.html#/s/' + encodeURIComponent(hit.id) : 'servers.html#/servers/new'; wrap.appendChild(b);
    }
    function result(r, a, kind) {
      const mine = ours(a.host) || /welloby\.com/i.test((r.motd && r.motd.clean) || '');   // our own server, also when its number is typed
      box.textContent = ''; box.dataset.s = r.online ? 'on' : 'off';
      const top = el('div', 'st-top'), name = a.host + (a.port ? ':' + a.port : '');
      if (r.online && kind === 'java' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(r.icon || '')) { const i = el('img', 'st-icon'); i.src = r.icon; i.alt = ''; i.width = i.height = 64; top.appendChild(i); }
      const t = el('div'); t.appendChild(el('p', 'st-word', r.online ? 'Online' : 'Offline')); const h = el('h2', 'st-h', name); h.setAttribute('translate', 'no'); t.appendChild(h); top.appendChild(t); box.appendChild(top);
      if (!r.online) {
        box.appendChild(el('p', '', kind === 'java' ? 'No Java server answered at this address.' : 'No Bedrock server answered at this address.'));
        const ul = el('ul', 'st-tips');
        ['Check the address and the port for typing mistakes.', kind === 'java' ? 'Is it a Bedrock server? Press Bedrock and check again.' : 'Is it a Java server? Press Java and check again.', 'Is it your own server? Check that it is running and that the port is open in your router and firewall.', 'Some big servers block status checks and look offline here.'].forEach(x => ul.appendChild(el('li', '', x)));
        box.appendChild(ul); return;
      }
      const raw = String((r.motd && r.motd.raw) || '').slice(0, 600).split('\n').slice(0, 2).join('\n');
      if (raw.trim()) { const m = el('div', 'mc-motd'); paint(m, raw); box.appendChild(m); }
      const dl = el('dl', 'st-dl'), p = r.players || {}, v = r.version || {};
      if (typeof p.online === 'number') line(dl, 'Players online', n0(p.online) + (typeof p.max === 'number' && !mine ? ' of ' + n0(p.max) : ''));
      const ver = String(v.name_clean || v.name || '').slice(0, 60); if (ver && !mine) line(dl, 'Version', ver);
      line(dl, 'Edition', kind === 'java' ? 'Java' : 'Bedrock');
      if (r.gamemode) line(dl, 'Game mode', String(r.gamemode).slice(0, 30));
      const port = (r.srv_record && r.srv_record.port) || r.port; if (port) line(dl, 'Port', String(port));
      if (r.retrieved_at) line(dl, 'Checked', new Date(r.retrieved_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      box.appendChild(dl);
    }
    async function check() {
      const a = clean(inp.value), kind = picked(kinds), me = ++run;
      bad(inp, !a || a.v6); box.hidden = false; go.disabled = false;
      if (!a) { say('That is not a server address', 'Type it like play.example.com, or with a port like play.example.com:25565.'); return; }
      if (a.v6) { say('This kind of address is not supported', 'Use the name of the server or its IPv4 address, for example play.example.com.'); return; }
      if (home(a.host)) { say('That address only works in your own home', 'It is a private address. Other people, and this page, need your public address or your domain.'); return; }
      box.dataset.s = 'wait'; box.textContent = ''; box.appendChild(el('p', 'st-word', 'Checking')); go.disabled = true;
      try { history.replaceState(null, '', '#' + kind + '/' + a.host + (a.port ? ':' + a.port : '')); } catch (e) { /* the address stays */ }
      try {
        const r = await ask(kind, a); if (me !== run) return;
        result(r, a, kind); if (r.online) listed(a, kind, me);
      } catch (e) { if (me === run) say('The check did not work', e.message === 'slow' ? 'Too many checks at once. Wait a few seconds and try again.' : 'The status service did not answer. Try again in a minute.'); }
      if (me === run) go.disabled = false;
    }
    form.addEventListener('submit', e => { e.preventDefault(); check(); });
    seg(kinds, () => { if (inp.value.trim() && !box.hidden) check(); });
    $$('[data-st-try]', st).forEach(b => b.addEventListener('click', () => { inp.value = b.dataset.stTry; $$('button', kinds).forEach(x => x.setAttribute('aria-pressed', x.value === b.value ? 'true' : 'false')); check(); }));
    const m = /^#(java|bedrock)\/([^\/]+)$/.exec(location.hash);
    if (m) { try { inp.value = decodeURIComponent(m[2]); } catch (e) { inp.value = ''; } $$('button', kinds).forEach(x => x.setAttribute('aria-pressed', x.value === m[1] ? 'true' : 'false')); if (inp.value) check(); }
  }

  /* ---------- 2. MOTD maker ---------- */
  const mo = $('[data-motd]');
  if (mo) {
    const rows = $$('[data-mo-line]', mo), prev = $$('[data-mo-prev]', mo), out = $('[data-mo-out]', mo), kind = $('[data-mo-kind]', mo), tip = $('[data-mo-tip]', mo), nameIn = $('[data-mo-name]', mo);
    let last = rows[0];
    const amp = s => s.replace(/&(?=[0-9a-fk-orx])/gi, '\u00a7'), back = s => s.replace(/\u00a7/g, '&');
    /* letter widths of the game's own font, in its pixels, with the gap after each letter (6 when not named) */
    const W = { 2: "i!.,:;|'", 3: 'l`', 4: 'It[] ', 5: 'fk()<>{}"*' }, wide = {}; Object.keys(W).forEach(w => { for (const c of W[w]) wide[c] = +w; }); wide['@'] = wide['~'] = 7;
    const px = raw => parse(raw).reduce((n, p) => n + [...p.t].reduce((k, c) => k + (wide[c] || 6) + (p.l ? 1 : 0), 0), 0);
    const FULL = 271;   // width of one text line in the game's server list
    const near = hex => { const q = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), a = q(hex); let best = 'f', bd = 1e9; Object.keys(COL).forEach(k => { const b = q(COL[k][1]), x = a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0); if (x < bd) { bd = x; best = k; } }); return best; };
    const codes = raw => { let s = '', was = null; parse(raw).forEach(p => { const c = p.c ? near(p.c) : 'r', f = Object.keys(FMT).filter(k => p[k]).join(''); if (c + f !== was) s += '\u00a7' + c + [...f].map(k => '\u00a7' + k).join(''); was = c + f; s += p.t; }); return s; };
    const mini = raw => parse(raw).map(p => { const f = Object.keys(FMT).filter(k => p[k]).map(k => FMT[k]), k = p.c && Object.keys(COL).find(x => COL[x][1] === p.c), c = p.c ? [k ? TAGS[k] : '#' + p.c] : [], t = c.concat(f); return t.map(x => '<' + x + '>').join('') + p.t.replace(/\\/g, '\\\\').replace(/</g, '\\<') + t.reverse().map(x => '</' + x + '>').join(''); }).join('');
    const esc = s => [...s].map(c => { const n = c.codePointAt(0); return c === '\\' ? '\\\\' : n > 126 || n < 32 ? [...Array(c.length)].map((_, i) => '\\u' + c.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')).join('') : c; }).join('');
    const bare = s => s.replace(/^\u00a7r/, ''), hasCode = s => s.includes('\u00a7');
    function draw() {
      const raw = rows.map(r => amp(r.value)); raw.forEach((r, i) => paint(prev[i], r));
      $('[data-mo-pname]', mo).textContent = nameIn.value.trim() || 'My server';
      const over = raw.map((r, i) => px(r) > FULL ? i + 1 : 0).filter(Boolean), free = raw.some(r => /\u00a7x/i.test(r)), k = picked(kind);
      const two = raw[1].trim() !== '';
      out.value = k === 'file' ? 'motd=' + esc(bare(codes(raw[0]))).replace(/^ /, '\\u0020') + (two ? '\\n' + esc(hasCode(raw[0]) ? codes(raw[1]) : bare(codes(raw[1]))) : '') : k === 'mini' ? mini(raw[0]) + (two ? '<newline>' + mini(raw[1]) : '') : back(raw[0]) + (two ? '\n' + (hasCode(raw[0]) && !/^ *\u00a7[0-9a-frx]/i.test(raw[1]) ? '&r' : '') + back(raw[1]) : '');
      tip.textContent = over.length ? 'Line ' + over.join(' and ') + ' is probably too long: the game would break it.' : k === 'file' ? (free ? 'server.properties knows only the 16 Minecraft colors, so the color blend is matched to the closest ones. For the full blend use a MOTD plugin and the MiniMessage text.' : 'Put this line into server.properties in place of the old motd line, then restart the server.') : k === 'mini' ? 'For plugins that read MiniMessage.' : 'For plugins that read & codes.';
      try { localStorage.setItem('welloby.motd', JSON.stringify([rows[0].value, rows[1].value, nameIn.value])); } catch (e) { /* not kept */ }
    }
    const put = code => { const a = last.selectionStart, b = last.selectionEnd, v = last.value; last.value = v.slice(0, a) + code + v.slice(a); last.focus(); last.setSelectionRange(a + code.length, b + code.length); draw(); };
    rows.concat(nameIn).forEach(r => { r.addEventListener('input', draw); }); rows.forEach(r => r.addEventListener('focus', () => { last = r; }));
    const pal = $('[data-mo-pal]', mo);
    Object.keys(COL).forEach(k => { const b = el('button', 'mo-c'); b.type = 'button'; b.style.background = '#' + COL[k][1]; b.title = COL[k][0] + ' (&' + k + ')'; b.setAttribute('aria-label', COL[k][0]); b.addEventListener('click', () => put('&' + k)); pal.appendChild(b); });
    $$('[data-mo-f]', mo).forEach(b => b.addEventListener('click', () => put('&' + b.dataset.moF)));
    $('[data-mo-center]', mo).addEventListener('click', () => { const t = last.value.trim(), free = FULL - px(amp(t)); last.value = ' '.repeat(Math.max(0, Math.round(free / 2 / 4))) + t; last.focus(); draw(); });
    $('[data-mo-blend]', mo).addEventListener('click', () => {
      const t = [...parse(amp(last.value)).map(p => p.t).join('')], q = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), a = q($('[data-mo-from]', mo).value), b = q($('[data-mo-to]', mo).value), bold = /&l/i.test(last.value) ? '&l' : '', m = Math.max(1, t.length - 1);
      last.value = t.map((c, i) => c === ' ' ? c : '&x' + a.map((v, k) => Math.round(v + (b[k] - v) * i / m).toString(16).padStart(2, '0')).join('').replace(/./g, '&$&') + bold + c).join(''); last.focus(); draw();
    });
    $('[data-mo-plain]', mo).addEventListener('click', () => { last.value = parse(amp(last.value)).map(p => p.t).join(''); last.focus(); draw(); });
    seg(kind, draw); $('[data-mo-copy]', mo).addEventListener('click', () => copy(out.value));
    try { const o = JSON.parse(localStorage.getItem('welloby.motd')); if (Array.isArray(o) && (o[0] || o[1])) { rows[0].value = String(o[0]); rows[1].value = String(o[1]); nameIn.value = String(o[2] || ''); } } catch (e) { /* the example stays */ }
    draw();
  }

  /* ---------- 3. circle and sphere generator ---------- */
  const ci = $('[data-circle]');
  if (ci) {
    const cv = $('canvas', ci), g = cv.getContext('2d'), shape = $('[data-ci-shape]', ci), wall = $('[data-ci-wall]', ci), wi = $('[data-ci="w"]', ci), le = $('[data-ci="l"]', ci), lay = $('[data-ci="y"]', ci), say = $('[data-ci-say]', ci), row = $('[data-ci-row]', ci);
    let cells = [], W = 0, L = 0, H = 1, hot = -1, total = 0;
    const MAX = { circle: 200, sphere: 100, dome: 100 };
    const num = (e, max) => { const v = Math.round(Number(e.value)); return isFinite(v) && v >= 1 ? Math.min(max, v) : 0; };
    /* the middle of a block counts: inside when it is not further from the centre than the edge */
    const at = (x, z, y) => { if (x < 0 || z < 0 || y < 0 || x >= W || z >= L || y >= H) return false; const a = (x + .5) * 2 / W - 1, b = (z + .5) * 2 / L - 1, c = H > 1 ? (y + .5) * 2 / H - 1 : 0; return a * a + b * b + c * c <= 1.000001; };
    const has = (x, z, y, kind) => {
      if (!at(x, z, y)) return false; if (kind === 'fill') return true;
      if (!at(x - 1, z, y) || !at(x + 1, z, y) || !at(x, z - 1, y) || !at(x, z + 1, y) || (H > 1 && (!at(x, z, y - 1) || !at(x, z, y + 1)))) return true;
      if (kind !== 'thick') return false;
      return !at(x - 1, z - 1, y) || !at(x + 1, z - 1, y) || !at(x - 1, z + 1, y) || !at(x + 1, z + 1, y);
    };
    const stacks = n => { const s = Math.floor(n / 64), r = n % 64; return s ? n0(s) + (s === 1 ? ' stack' : ' stacks') + (r ? ' and ' + r : '') : String(n); };
    function calc() {
      const sh = picked(shape), kind = picked(wall), max = MAX[sh], round = sh === 'circle'; ci.dataset.shape = sh;
      W = num(wi, max); L = round ? num(le, max) : W; H = round ? 1 : W; [wi, le].forEach(e => { e.max = max; bad(e, !num(e, 1e9)); });
      if (!W || !L) { say.textContent = 'Type a size from 1 to ' + max + '.'; return; }
      const low = sh === 'dome' ? Math.floor(H / 2) : 0, n = H - low; lay.max = n; if (+lay.value > n) lay.value = n;
      total = 0; cells = [];
      for (let y = low; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) if (has(x, z, y, kind)) { total++; if (y === low + +lay.value - 1 || round) { (cells[z] = cells[z] || [])[x] = 1; } }
      const here = cells.reduce((s, r) => s + (r ? r.filter(Boolean).length : 0), 0);
      $('[data-ci-lay]', ci).textContent = 'Layer ' + lay.value + ' of ' + n + (+lay.value === 1 ? ' (bottom)' : +lay.value === n ? ' (top)' : '');
      say.textContent = (round ? 'This ' + (W === L ? 'circle' : 'oval') + ' needs ' : 'This layer needs ' + n0(here) + '. The whole ' + (sh === 'dome' ? 'dome' : 'sphere') + ' needs ') + n0(total) + ' blocks' + (total >= 64 ? ' (' + stacks(total) + ').' : '.') + (Number(wi.value) > max || (round && Number(le.value) > max) ? ' The largest size here is ' + max + '.' : '');
      hot = -1; tell(); draw();
    }
    let unit = 1;
    function draw(c = g, u = 0) {
      const big = Math.max(W, L), box = cv.parentNode.clientWidth, dpr = Math.min(2, devicePixelRatio || 1);
      if (!u) { unit = Math.max(2, Math.floor(Math.min(box, 720) * dpr / big)); cv.width = unit * W + 1; cv.height = unit * L + 1; cv.style.width = cv.width / dpr + 'px'; u = unit; }
      c.fillStyle = '#17150f'; c.fillRect(0, 0, u * W + 1, u * L + 1);
      if (hot >= 0) { c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(0, hot * u, u * W, u); }
      for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) if (cells[z] && cells[z][x]) { c.fillStyle = z === hot ? '#ffd9a8' : (x + z) % 2 ? '#ff7a2f' : '#f26a1e'; c.fillRect(x * u, z * u, u, u); }
      if (u >= 5) { c.fillStyle = 'rgba(243,236,219,.16)'; for (let x = 0; x <= W; x++) c.fillRect(x * u, 0, 1, u * L); for (let z = 0; z <= L; z++) c.fillRect(0, z * u, u * W, 1); }
      c.fillStyle = 'rgba(243,236,219,.75)'; const t = Math.max(1, Math.round(u / 8)); c.fillRect(Math.round(W * u / 2 - t / 2), 0, t, u * L); c.fillRect(0, Math.round(L * u / 2 - t / 2), u * W, t);
    }
    function tell() {   // one row in words: what to place, block by block
      if (hot < 0) { row.textContent = 'Press a row in the picture to read it block by block.'; return; }
      const r = cells[hot] || [], parts = []; let x = 0;
      while (x < W) { const on = !!r[x]; let k = 0; while (x < W && !!r[x] === on) { x++; k++; } parts.push(k + (on ? (k === 1 ? ' block' : ' blocks') : ' empty')); }
      row.textContent = 'Row ' + (hot + 1) + ' of ' + L + ', from the left: ' + parts.join(', ') + '.';
    }
    cv.addEventListener('click', e => { const q = cv.getBoundingClientRect(), z = Math.floor((e.clientY - q.top) / q.height * L); hot = z === hot ? -1 : Math.max(0, Math.min(L - 1, z)); tell(); draw(); });
    $$('[data-ci-step]', ci).forEach(b => b.addEventListener('click', () => { hot = Math.max(0, Math.min(L - 1, hot < 0 ? 0 : hot + +b.dataset.ciStep)); tell(); draw(); }));
    $$('[data-ci-y]', ci).forEach(b => b.addEventListener('click', () => { lay.value = Math.max(1, Math.min(+lay.max, +lay.value + +b.dataset.ciY)); calc(); }));
    let same = true;   // width and length go together until the length is typed by hand
    wi.addEventListener('input', () => { if (same) le.value = wi.value; calc(); }); le.addEventListener('input', () => { same = le.value === wi.value; calc(); }); lay.addEventListener('input', calc);
    seg(shape, v => { if (v !== 'circle' && +wi.value > 100) { wi.value = 100; if (same) le.value = 100; } lay.value = 1; calc(); }); seg(wall, calc);
    $('[data-ci-png]', ci).addEventListener('click', () => {
      const u = Math.max(4, Math.min(24, Math.floor(1600 / Math.max(W, L)))), c = d.createElement('canvas'), was = hot; c.width = u * W + 1; c.height = u * L + 1; hot = -1; draw(c.getContext('2d'), u); hot = was;
      const a = el('a'); a.href = c.toDataURL('image/png'); a.download = picked(shape) + '-' + W + (L !== W ? 'x' + L : '') + (H > 1 ? '-layer-' + lay.value : '') + '.png'; a.click();
    });
    let t = 0; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => draw(), 120); }); calc();
  }

  /* ---------- 4. stack and chest calculator ---------- */
  const sk = $('[data-stacks]');
  if (sk) {
    const size = $('[data-sk-size]', sk), f = k => $('[data-sk="' + k + '"]', sk), out = $('[data-sk-out]', sk), keys = ['items', 'stacks', 'chests', 'doubles', 'shulkers'];
    const per = () => { const s = +picked(size); return { items: 1, stacks: s, chests: 27 * s, doubles: 54 * s, shulkers: 27 * s }; };
    const val = e => { const t = e.value.replace(/[,\s]/g, ''), v = t === '' ? 0 : /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; bad(e, isNaN(v)); return v; };
    const nice = v => String(Math.round(v * 100) / 100);
    const plural = (n, w) => n0(n) + ' ' + w + (n === 1 ? '' : /(ch|x)$/.test(w) ? 'es' : 's');
    let src = 'items';
    function calc(from) {
      src = from; const p = per(), v = val(f(from)); if (isNaN(v)) { out.textContent = 'Type a number, for example 5000.'; return; }
      const items = Math.min(1e12, Math.ceil(v * p[from] - 1e-9)), s = p.stacks;
      keys.forEach(k => { if (k !== from) { f(k).value = nice(items / p[k]); bad(f(k), false); } });
      out.textContent = ''; const add = (k, t) => { const li = el('li'); li.appendChild(el('b', '', k)); li.appendChild(el('span', '', t)); out.appendChild(li); };
      if (!items) { add('Nothing yet', 'Type how many items you have.'); return; }
      const st2 = Math.floor(items / s), rest = items % s, slots = Math.ceil(items / s);
      const fill = (slotsPer, one) => { const full = Math.floor(slots / slotsPer), left = slots % slotsPer; return full ? plural(full, one) + ' full' + (left ? ' and ' + plural(left, 'slot') + ' of one more' : '') : plural(left, 'slot') + ' of one ' + one; };
      add('Items', n0(items)); if (s > 1) add('Stacks of ' + s, st2 ? plural(st2, 'stack') + (rest ? ' and ' + plural(rest, 'item') : '') : plural(rest, 'item'));
      add('In chests', fill(27, 'chest')); add('In double chests', fill(54, 'double chest')); add('In shulker boxes', fill(27, 'shulker box'));
      const boxes = Math.ceil(slots / 27); add('Those boxes in double chests', fill2(boxes)); add('In your inventory', slots <= 36 ? 'Fits: ' + slots + ' of 36 slots' : 'Too much for one trip: ' + n0(Math.ceil(slots / 36)) + ' trips with an empty inventory');
      function fill2(b) { return b <= 54 ? plural(b, 'box') + ' in one double chest' : plural(Math.ceil(b / 54), 'double chest') + ' for ' + plural(b, 'box'); }
    }
    keys.forEach(k => f(k).addEventListener('input', () => calc(k))); seg(size, () => calc(src));
    $$('[data-sk-try]', sk).forEach(b => b.addEventListener('click', () => { f('items').value = b.dataset.skTry; calc('items'); }));
    calc('items');
  }
})();
