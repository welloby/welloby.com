/* Welloby home page: everything around the live spawn (assets/world.js): the way in and out, the hotbar, the six
   things to find, sounds made by code, phone controls, the full-screen live map, and things rising in as you scroll.
   Copy buttons, the live status, tabs, the menu and the help bot are site.js and its friends, as on every page. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement, W = window.W6 || {};
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches, coarse = matchMedia('(pointer: coarse)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const on = (n, f) => document.addEventListener('w6:' + n, e => f(e.detail || {}));
  const hero = $('[data-hero]'), cv = $('[data-world]');
  const GAME = document.documentElement.dataset.game || '';   // set on a mini-game page: no finds, no automatic new start; the game's own script decides

  /* ---------- sounds, made by code; only after you walk in ---------- */
  let ac = null, mute = false;
  const audio = () => { if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (A) ac = new A(); } if (ac && ac.state === 'suspended') ac.resume(); return ac; };
  /* Setting up sound can hold the page for a moment (up to a third of a second on a PC whose sound was asleep). Do it when the
     mouse button goes down or a key is pressed, before the click starts the game, so the game itself starts without a stall. */
  const warm = e => { if (e.type === 'pointerdown' && e.pointerType !== 'mouse') return; removeEventListener('pointerdown', warm, true); removeEventListener('keydown', warm, true); removeEventListener('touchend', warm, true); audio(); };
  addEventListener('pointerdown', warm, true); addEventListener('keydown', warm, true); addEventListener('touchend', warm, true);
  const noise = (dur, freq, vol, to) => {
    if (mute || !audio()) return; const n = ac.sampleRate * dur | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; if (to) f.frequency.exponentialRampToValueAtTime(to, ac.currentTime + dur); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(ac.destination); s.start();
  };
  const beep = (freq, dur, vol, at = 0, to) => {
    if (mute || !audio()) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = 'triangle'; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + .02);
  };

  /* ---------- bits that fly when something breaks ---------- */
  const bc = $('[data-wbits]'), bx = bc && bc.getContext('2d'); let bits = [], bitsOn = false;
  const burst = (color, n, power) => {
    if (still || !bx) return; const w = bc.clientWidth, h = bc.clientHeight;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = power * (.3 + Math.random()); bits.push({ x: w / 2, y: h / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - power * .5, s: 5 + Math.random() * 9, c: color, t: 0, l: .5 + Math.random() * .5 }); }
    if (!bitsOn) { bitsOn = true; requestAnimationFrame(drawBits); }
  };
  let bt = 0;
  const drawBits = now => {
    const dt = Math.min(.05, (now - bt) / 1000 || .016); bt = now; const d = Math.min(devicePixelRatio || 1, 2), w = bc.clientWidth, h = bc.clientHeight;
    if (bc.width !== Math.round(w * d)) { bc.width = Math.round(w * d); bc.height = Math.round(h * d); } bx.setTransform(d, 0, 0, d, 0, 0); bx.clearRect(0, 0, w, h);
    bits = bits.filter(b => (b.t += dt) < b.l); for (const b of bits) { b.vy += 1500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; bx.globalAlpha = 1 - b.t / b.l; bx.fillStyle = b.c; bx.fillRect(b.x - b.s / 2, b.y - b.s / 2, b.s, b.s); }
    bx.globalAlpha = 1; if (bits.length) requestAnimationFrame(drawBits); else bitsOn = false;
  };
  const flash = red => { const f = $('[data-flash]'); if (still || !f) return; f.classList.remove('is-on', 'is-red'); void f.offsetWidth; if (red) f.classList.add('is-red'); f.classList.add('is-on'); };

  /* ---------- the six things to find: every one is a fact about the real server ---------- */
  const FACTS = {
    break: ['No spawn protection.', 'On the real server that block stays broken.'],
    place: ['No ranks. No shop.', 'No whitelist either. Everybody starts the same.'],
    xray: ['Hacks allowed.', 'Hacked clients, xray, duping, alts. Cracked accounts work too.'],
    boom: ['Never reset.', 'On the real server that hole stays. The map opened on 6 September 2026.'],
    death: ['You drop your items.', 'That fall killed you. You start again within 100 blocks of X 0, Z 0, with five cookies. Hard difficulty.'],
    top: ['Built by players.', 'Every block of this was put here by players, up to the build limit at Y 319.']
  };
  const found = new Set(), toastEl = $('[data-toast]'); let toastT = 0, queue = [], showing = false;
  const nextToast = () => {
    if (!queue.length) { showing = false; toastEl.classList.remove('is-on'); return; } showing = true; const [a, b] = queue.shift();
    $('b', toastEl).textContent = a; $('span', toastEl).textContent = b; toastEl.classList.add('is-on');
    clearTimeout(toastT); toastT = setTimeout(() => { toastEl.classList.remove('is-on'); toastT = setTimeout(nextToast, 380); }, 3200 + b.length * 26);
  };
  const toast = (a, b) => { queue.push([a, b]); if (!showing) nextToast(); };
  window.W6ui = { toast, flash: r => flash(r), beep: (...a) => beep(...a), noise: (...a) => noise(...a), burst: (...a) => burst(...a) };   // for the mini-game pages
  const find = k => {
    if (GAME || found.has(k) || !FACTS[k]) return; found.add(k); const li = $(`[data-find="${k}"]`); if (li) { li.textContent = FACTS[k][0]; li.classList.add('is-got'); }
    $('[data-found]').textContent = found.size; toast(FACTS[k][0], FACTS[k][1]); beep(660, .1, .12); beep(990, .16, .12, .09);
    if (found.size === 6) { toast('That is the whole server.', coarse ? 'Now do it for real: mc.welloby.com' : 'Now do it for real. Press C to copy mc.welloby.com'); beep(1320, .3, .12, .5); }
    W.stats.found = found.size;
  };
  on('break', d => { burst(d.color, 14, 420); noise(.13, 1100, .5); find('break'); });
  on('place', () => { noise(.09, 520, .5); find('place'); });
  on('xray', d => { beep(d.on ? 520 : 380, .12, .1); if (d.on) find('xray'); });
  on('boom', d => { if (d.near < 60) { flash(false); burst('#ffb060', 46, 900); burst('#3a3a3a', 30, 700); } noise(1.3, 520, clamp(1.2 - d.near / 80, .15, 1), 50); find('boom'); });
  on('land', d => noise(.09, 260, clamp(d.fall / 20, .15, .6)));
  on('death', () => { flash(true); beep(300, .5, .16, 0, 70); find('death'); if (!GAME) setTimeout(() => { if (W.randomSpawn) W.randomSpawn(); }, 700); });

  /* ---------- hotbar and keys ---------- */
  const slots = $$('[data-slot]');
  const pick = name => { W.slot = name; slots.forEach(b => b.classList.toggle('is-on', b.dataset.slot === name)); };
  slots.forEach(b => b.addEventListener('click', () => pick(b.dataset.slot)));
  const copyIp = () => { const b = $('[data-copy="mc.welloby.com"]'); if (b) b.click(); };
  const setMute = v => { mute = v; $$('[data-t="mute"]').forEach(b => b.classList.toggle('is-on', !mute)); };
  addEventListener('keydown', e => {
    if (!W.locked) return; const n = { Digit1: 0, Digit2: 1, Digit3: 2 }[e.code];
    if (n != null) pick(slots[n].dataset.slot); else if (e.code === 'KeyX' && !e.repeat) W.xray(); else if (e.code === 'KeyC' && !e.repeat) copyIp(); else if (e.code === 'KeyM' && !e.repeat) { setMute(!mute); toast(mute ? 'Sound off.' : 'Sound on.', 'M switches it.'); } else if (e.code === 'KeyR' && !e.repeat && !GAME) W.respawn();
  });
  addEventListener('wheel', e => { if (!W.locked) return; const i = slots.findIndex(b => b.classList.contains('is-on')); pick(slots[(i + (e.deltaY > 0 ? 1 : slots.length - 1)) % slots.length].dataset.slot); }, { passive: true });

  /* ---------- in and out ---------- */
  const walkBtn = $('[data-walk]'); let touching = false;
  const walk = () => { if (!W.ok || !W.lock) return; audio(); scrollTo(0, 0); if (coarse) { touching = true; W.touchPlay(true); } else W.lock(); };
  if (walkBtn) walkBtn.addEventListener('click', walk);
  if (cv) cv.addEventListener('click', () => { if (!W.locked && !W.touch && !coarse) walk(); });
  on('lock', () => { if (walkBtn) walkBtn.textContent = 'Back in'; setMute(mute); });
  const leave = $('[data-leave]'); if (leave) leave.addEventListener('click', () => { touching = false; W.touchPlay(false); });
  on('show', () => slots.forEach(b => { $('i', b).style.backgroundImage = `url(${W.icon(b.dataset.slot)})`; }));

  /* ---------- the readout, the label in the world, the top of the tower ---------- */
  const xyz = $('[data-xyz]'), tag = $('[data-tag="top"]'), TOP = [0.5, 322, -20.5]; let fr = 0, seen = false;
  on('frame', () => {
    fr++; const p = W.pos;
    if (fr % 6 === 0 && (W.locked || W.touch)) { xyz.textContent = `X ${Math.floor(p[0])}   Y ${Math.floor(p[1])}   Z ${Math.floor(p[2])}${W.fly ? '   FLY' : ''}`; if (p[1] > 300) find('top'); }
    if (tag) {
      if (fr % 15 === 1) seen = W.visible(TOP[0], TOP[1], TOP[2]);
      const s = W.project(TOP[0], TOP[1], TOP[2]), w = hero.clientWidth, h = hero.clientHeight, okk = s && seen && s[0] > .02 && s[0] < .98 && s[1] > .08 && s[1] < .8;
      tag.hidden = false; tag.classList.toggle('is-off', !okk);
      if (okk) { const left = s[0] * w + tag.offsetWidth + 20 > w; tag.classList.toggle('is-left', left); tag.style.transform = `translate3d(${(s[0] * w + (left ? 4 : -4)).toFixed(1)}px,${(s[1] * h).toFixed(1)}px,0) translate(${left ? '-100%' : '0'},-50%)`; }
    }
  });

  /* ---------- phones: a stick to move, drag to look, buttons to break and build ---------- */
  if (coarse && cv) {
    const joy = $('[data-joy]'), knob = joy && $('i', joy); let jid = null, lid = null, lx = 0, ly = 0;
    const setJoy = t => { const r = joy.getBoundingClientRect(), dx = clamp((t.clientX - r.left - r.width / 2) / (r.width / 2), -1, 1), dy = clamp((t.clientY - r.top - r.height / 2) / (r.height / 2), -1, 1); W.joy = [dx, dy]; knob.style.transform = `translate(${dx * 36}px,${dy * 36}px)`; };
    joy.addEventListener('touchstart', e => { e.preventDefault(); jid = e.changedTouches[0].identifier; setJoy(e.changedTouches[0]); }, { passive: false });
    joy.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === jid) setJoy(t); }, { passive: false });
    const endJoy = e => { for (const t of e.changedTouches) if (t.identifier === jid) { jid = null; W.joy = [0, 0]; knob.style.transform = ''; } };
    joy.addEventListener('touchend', endJoy); joy.addEventListener('touchcancel', endJoy);
    cv.addEventListener('touchstart', e => { if (!W.touch) return; const t = e.changedTouches[0]; lid = t.identifier; lx = t.clientX; ly = t.clientY; }, { passive: true });
    cv.addEventListener('touchmove', e => { if (!W.touch) return; e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === lid) { W.look((t.clientX - lx) * .006, (t.clientY - ly) * .006); lx = t.clientX; ly = t.clientY; } }, { passive: false });
    $$('[data-t]').forEach(b => {
      const k = b.dataset.t, down = e => { e.preventDefault(); if (k === 'break') W.act('break', true); else if (k === 'place') W.act('place', true); else if (k === 'fly') { W.act('fly', true); } else if (k === 'xray') W.xray(); else if (k === 'mute') setMute(!mute); else W.key(k === 'up' ? 'Space' : 'ShiftLeft', true); }, up = () => { if (k === 'break') W.act('break', false); else if (k === 'up' || k === 'down') W.key(k === 'up' ? 'Space' : 'ShiftLeft', false); };
      b.addEventListener('touchstart', down, { passive: false }); b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    });
    on('frame', () => { const f = $('[data-t="fly"]'); if (f) f.classList.toggle('is-on', !!W.fly); });
  }

  /* ---------- the rest of the page ---------- */
  const day = Math.max(0, Math.floor((Date.now() - Date.UTC(2026, 8, 6)) / 864e5));
  $$('[data-day]').forEach(d => d.textContent = day.toLocaleString('en-US')); $$('[data-day-wrap]').forEach(d => d.hidden = false);
  if ('IntersectionObserver' in window) {
    /* Help steps aside while the address card's Copy buttons are where it floats (site.js does this for the old card) */
    const card = $('[data-addr]'); if (card) new IntersectionObserver(es => root.classList.toggle('card-in-view', es[0].isIntersecting)).observe(card);
    if (!still) {
      const rise = $$('.facts-say,.facts-l li,.addr-card,.rows a,.hm .h,.joinbox,.words div,.words-red,.fq .qa details,.gal-track,.dband-grid>*,.vd .box');
      rise.forEach((e, i) => { e.setAttribute('data-rise', ''); if (e.matches('.rows a,.facts-l li,.words div,.fq .qa details')) e.style.transitionDelay = (i % 5) * 70 + 'ms'; });
      const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); e.target.classList.add('is-in'); } }), { threshold: .12 });
      rise.forEach(e => io.observe(e));
      /* a link to a section, a search hit or the keyboard may land on something not yet risen: show all at once then */
      const all = () => rise.forEach(e => e.classList.add('is-in')); addEventListener('hashchange', all); addEventListener('keydown', e => { if (e.key === 'Tab') all(); }, { once: true }); if (location.hash.length > 1) all();
    }
  }

  /* ---------- the live map, full screen (as in the draft before; the wait is still a clock stand-in) ---------- */
  const mapEl = $('[data-map]'), mapFrame = $('[data-map-frame]');
  if (mapEl && mapFrame) {
    const MAP = 'https://map.welloby.com/#world:-60:70:65:' + (coarse ? 1200 : 520) + ':0.60:0.74:0:0:perspective', MAP_WAIT = 20000; let open = false, t = 0, back = null;
    /* while the map covers the page: the page under it cannot take the keyboard, and the 3D spawn stops drawing (two 3D scenes at once is too much for phones) */
    const under = on => { $$('main, .bar, .site-foot, .kz, .terms-strip').forEach(e => { e.inert = on; }); if (W.pause) W.pause(on); };
    const close = () => { if (!open) return; open = false; clearTimeout(t); mapEl.hidden = true; mapEl.classList.remove('is-live'); root.classList.remove('lmap-open'); mapFrame.src = 'about:blank'; under(false); if (back) back.focus(); };
    mapFrame.addEventListener('load', () => { if (open) t = setTimeout(() => mapEl.classList.add('is-live'), still ? 0 : MAP_WAIT); });
    $$('[data-map-open]').forEach(b => b.addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); if (open) return; open = true; back = b; mapEl.hidden = false; root.classList.add('lmap-open'); under(true); mapFrame.src = MAP; $('[data-map-close]').focus(); }));
    $('[data-map-close]').addEventListener('click', close); addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  }
})();
