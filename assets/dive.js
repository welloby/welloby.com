/* Elytra Dive (elytra-dive.html): glide down through rings between the towers of the real spawn. Runs on the walk-in
   world (world.js) and its controls (home.js). The flight uses the game's own elytra numbers, 20 steps a second: you glide and
   sink, nose down gives speed, pulling up trades speed for height. Nothing pushes you forward except a rocket, and a rocket
   fires only when Space is pressed. The course is worked out from the world itself, the same for everyone. */
(() => {
  'use strict';
  const W = window.W6, UI = () => window.W6ui || {}, PL = () => window.WPlay || {};
  if (!W) return;
  const $ = s => document.querySelector(s), on = (n, f) => document.addEventListener('w6:' + n, e => f(e.detail || {}));
  const tEl = $('[data-g-time]'), dEl = $('[data-g-dist]'), spEl = $('[data-g-speed]'), rkEl = $('[data-g-rockets]'), note = $('[data-g-note]'), res = $('[data-g-res]'), bestEl = $('[data-g-best]'), shareBtn = $('[data-g-share]'), walk = $('[data-walk]'), cv = $('[data-world]');
  const KEY = 'welloby.dive3d.best', R = 4, EYE = 1.62, TICK = .05, ROCKETS = 3, BURN = 24, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  let N = 0, state = 'idle', rings = null, startAt = null, cur = 0, rockets = ROCKETS, burn = 0, t0 = 0, penalty = 0, fr = 0, spaceWas = 0, lastMs = 0, acc = 0, sayT = 0, clean = true, again = true;
  let pos = [0, 0, 0], was = [0, 0, 0], vel = [0, 0, 0];   // the eye, where it was one step ago, and blocks per step
  const secs = ms => (ms / 1000).toFixed(1);
  const showBest = () => { const b = PL().best ? PL().best(KEY) : null; if (b && bestEl) bestEl.textContent = secs(b) + ' s'; };
  const say = (t, ms) => { if (!note) return; note.textContent = t; clearTimeout(sayT); if (ms) sayT = setTimeout(() => { if (note.textContent === t) note.textContent = ''; }, ms); };

  /* the course: worked out from the world file by tools/course.mjs and put in here when the pages are built. It starts
     above the middle of spawn and winds down between the towers; every ring hangs in free air with a free way to it. */
  const COURSE = {"start":[14,334,-10],"rings":[[40,324,9,"x"],[59,312,23,"x"],[82,300,17,"x"],[95,288,-3,"z"],[90,276,-27,"z"],[73,264,-44,"z"],[56,252,-61,"z"],[39,240,-78,"z"],[16,228,-86,"x"],[-8,216,-90,"x"],[-28,206,-77,"x"],[-34,194,-54,"z"],[-37,184,-26,"z"],[-25,172,-5,"z"],[-10,160,14,"z"],[-16,148,37,"z"],[-31,136,55,"z"],[-55,128,58,"x"],[-79,116,61,"x"],[-91,104,82,"z"],[-83,92,104,"z"],[-53,82,114,"x"]]};
  const plan = () => {
    const pts = [COURSE.start].concat(COURSE.rings).map(a => ({ x: a[0], y: a[1], z: a[2], ax: a[3] }));
    startAt = pts[0]; rings = pts.slice(1); N = rings.length;
    rings.forEach(r => { r.cells = []; for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) if (Math.max(Math.abs(a), Math.abs(b)) === R) r.cells.push(r.ax === 'x' ? [r.x, r.y + b, r.z + a] : [r.x + a, r.y + b, r.z]); });
  };
  /* the rings are only shown, they are not blocks of the world: the next one is white and glows, the rest are grey */
  const paintRings = () => rings.forEach((r, i) => W.overlay('ring' + i, i < cur ? null : r.cells, i === cur ? 'white_wool' : 'gray_wool', i === cur));
  const mid = r => [r.x + .5, r.y + .5, r.z + .5];
  const aim = (from, to) => { const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], L = Math.hypot(dx, dy, dz) || 1; return { d: [dx / L, dy / L, dz / L], yaw: Math.atan2(dx, -dz), pitch: Math.asin(dy / L) }; };

  const rocket = () => {
    if (rockets < 1 || state !== 'fly') return;
    rockets--; burn = BURN; if (rkEl) rkEl.textContent = rockets; say(rockets ? 'Rocket. ' + rockets + ' left' : 'Last rocket', 1400);
    const u = UI(); if (u.noise) u.noise(.9, 2400, .5, 300); if (u.beep) u.beep(180, .5, .1, 0, 620); if (u.burst) u.burst('#ffd27a', 26, 700);
  };
  /* one step of the game's elytra flight (the same sums the game does 20 times a second) */
  const tick = () => {
    const d = W.dir(), pitch = -Math.asin(clamp(d[1], -1, 1)), hl = Math.hypot(d[0], d[2]), hs = Math.hypot(vel[0], vel[2]); let c = Math.cos(pitch); c *= c;
    vel[1] += .08 * (-1 + c * .75);
    if (vel[1] < 0 && hl > 0) { const k = vel[1] * -.1 * c; vel[0] += d[0] * k / hl; vel[1] += k; vel[2] += d[2] * k / hl; }
    if (pitch < 0 && hl > 0) { const k = hs * -Math.sin(pitch) * .04; vel[0] -= d[0] * k / hl; vel[1] += k * 3.2; vel[2] -= d[2] * k / hl; }
    if (hl > 0) { vel[0] += (d[0] / hl * hs - vel[0]) * .1; vel[2] += (d[2] / hl * hs - vel[2]) * .1; }
    vel[0] *= .99; vel[1] *= .98; vel[2] *= .99;
    if (burn > 0) { burn--; for (let i = 0; i < 3; i++) vel[i] += d[i] * .1 + (d[i] * 1.5 - vel[i]) * .5; }
    /* move in small parts, so that a fast dive cannot pass through a thin wall or through a ring unseen */
    const sp = Math.hypot(vel[0], vel[1], vel[2]), n = Math.max(1, Math.ceil(sp / .4));
    for (let i = 0; i < n && state === 'fly'; i++) {
      const a = pos.slice(); for (let k = 0; k < 3; k++) pos[k] += vel[k] / n;
      const r = rings[cur], ax = r.ax === 'x' ? 0 : 2, o = ax === 0 ? 2 : 0, m = mid(r), s0 = a[ax] - m[ax], s1 = pos[ax] - m[ax];
      if ((s0 < 0) !== (s1 < 0)) {   // through the plane the ring stands in
        const f = s0 / (s0 - s1), off = Math.max(Math.abs(a[1] + (pos[1] - a[1]) * f - m[1]), Math.abs(a[o] + (pos[o] - a[o]) * f - m[o]));
        if (off <= R - .5) { say('Ring ' + (cur + 1) + ' of ' + N, 1200); if (UI().beep) { UI().beep(880, .09, .09); UI().beep(1320, .14, .09, .07); } }
        else { penalty += 5000; clean = false; say('Missed ring ' + (cur + 1) + '. +5 s', 1800); if (UI().beep) UI().beep(200, .25, .1); }
        cur++; if (cur >= N) return finish(); paintRings();
      }
      const bx = Math.floor(pos[0]), bz = Math.floor(pos[2]);
      if (W.solid(bx, Math.floor(pos[1]), bz) || W.solid(bx, Math.floor(pos[1] - .7), bz)) return crash('Crashed');
      if (pos[1] < 50 || Math.abs(pos[0]) > 186 || Math.abs(pos[2]) > 124) return crash('Left the course');
    }
  };
  const hold = (dt, P) => {
    P.vx = P.vy = P.vz = 0; P.fly = true; P.ground = false;
    if (state !== 'fly') return;
    const h = W.hits('Space'); if (h !== spaceWas) { spaceWas = h; rocket(); }   // one press, one rocket: a held key counts once, a quick tap is not lost
    acc += dt; while (acc >= TICK && state === 'fly') { acc -= TICK; was = pos.slice(); tick(); }
    if (state !== 'fly') return;
    const a = acc / TICK; P.x = was[0] + (pos[0] - was[0]) * a; P.y = was[1] + (pos[1] - was[1]) * a - EYE; P.z = was[2] + (pos[2] - was[2]) * a;
  };
  /* put the player at a point, gliding towards the next ring */
  const launch = (from, to) => {
    const a = aim(from, to); pos = from.slice(); was = from.slice(); vel = a.d.map(v => v * 1.15); acc = 0; burn = 0; spaceWas = W.hits('Space');
    W.set({ x: from[0], y: from[1] - EYE, z: from[2], vx: 0, vy: 0, vz: 0, fly: true, yaw: a.yaw, pitch: a.pitch }); W.hold = hold;
  };
  const newFlight = () => {
    if (!rings) plan();
    cur = 0; rockets = ROCKETS; penalty = 0; clean = true; paintRings(); if (rkEl) rkEl.textContent = rockets;
    launch([startAt.x + .5, startAt.y, startAt.z + .5], mid(rings[0])); state = 'fly'; t0 = performance.now();
    if (res) res.hidden = true; if (shareBtn) shareBtn.hidden = true; say('Glide through the white ring. Space fires a rocket', 5000);
  };
  /* a crash costs 5 seconds and puts you back at the last ring you passed (the start, if none yet) */
  const crash = why => {
    if (state !== 'fly') return; state = 'dead'; penalty += 5000; clean = false; if (UI().flash) UI().flash(true); if (UI().noise) UI().noise(.4, 400, .5);
    say(why + '. +5 s, back to ' + (cur ? 'ring ' + cur : 'the start'));
    setTimeout(() => {
      if (state !== 'dead') return; if (!(W.locked || W.touch)) return stop();
      launch(cur ? mid(rings[cur - 1]) : [startAt.x + .5, startAt.y, startAt.z + .5], mid(rings[cur])); state = 'fly'; say('Go', 900);
    }, 900);
  };
  const stop = () => { state = 'idle'; W.hold = null; say(''); mark(null); };
  const finish = () => {
    state = 'won'; again = false; lastMs = Math.round(performance.now() - t0 + penalty); const b = PL().best(KEY, lastMs, true); paintRings(); mark(null);
    if (dEl) dEl.textContent = N; res.hidden = false; res.textContent = 'All ' + N + ' rings in ' + secs(lastMs) + ' s' + (clean ? ', clean flight' : '') + (b === lastMs ? '. New best.' : ''); shareBtn.hidden = false; showBest(); say('');
    W.hold = null; W.set({ fly: true }); if (UI().beep) [660, 880, 1100, 1320].forEach((f, i) => UI().beep(f, .16, .1, i * .09));
    if (document.pointerLockElement) document.exitPointerLock(); const lv = $('[data-leave]'); if (W.touch && lv) lv.click();
    PL().submit('dive', lastMs);
  };
  /* a small mark on the screen shows where the next ring is, also when it is behind you */
  let markEl = null;
  const mark = r => {
    if (!cv) return; if (!markEl) { markEl = document.createElement('div'); markEl.className = 'g-mark'; markEl.setAttribute('aria-hidden', 'true'); markEl.innerHTML = '<i></i><b></b>'; cv.parentElement.appendChild(markEl); }
    if (!r) { markEl.hidden = true; return; }
    const m = mid(r), p = W.project(m[0], m[1], m[2]), w = cv.clientWidth, h = cv.clientHeight, dist = Math.round(Math.hypot(m[0] - pos[0], m[1] - pos[1], m[2] - pos[2]));
    let x, y, off = false;
    if (p && p[0] > .04 && p[0] < .96 && p[1] > .08 && p[1] < .92) { x = p[0] * w; y = p[1] * h; }
    else { off = true; let dx = p ? p[0] - .5 : 0, dy = p ? p[1] - .5 : .5; if (!p) { const a = aim(pos, m), turn = Math.atan2(Math.sin(a.yaw - W.yaw), Math.cos(a.yaw - W.yaw)); dx = turn > 0 ? .5 : -.5; dy = 0; } const k = .46 / Math.max(Math.abs(dx), Math.abs(dy), .001); x = (.5 + dx * k) * w; y = (.5 + dy * k * .9) * h; }
    markEl.hidden = false; markEl.classList.toggle('is-off', off); markEl.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'; markEl.lastChild.textContent = dist;
  };
  on('frame', () => {
    const playing = W.locked || W.touch, now = performance.now();
    if (!playing) { again = true; if (state === 'fly' || state === 'dead') stop(); return; }
    if (state === 'won' && !again) return;   // the finished flight stays on the screen until the player starts another
    if (state === 'idle' || state === 'won') { newFlight(); return; }
    if (state !== 'fly') return;
    if (++fr % 3 === 0) { tEl.textContent = secs(now - t0 + penalty); dEl.textContent = cur; spEl.textContent = Math.round(Math.hypot(vel[0], vel[1], vel[2]) * 20); }
    mark(rings[cur]);
  });
  on('ready', () => { if (!rings) plan(); paintRings(); });
  on('unlock', () => { if (walk) walk.textContent = state === 'won' ? 'Fly again' : 'Start flight'; });
  addEventListener('keydown', e => { if (e.code === 'KeyR' && !e.repeat && (W.locked || W.touch) && !e.ctrlKey && !e.metaKey) newFlight(); });
  if (shareBtn) shareBtn.addEventListener('click', () => PL().share('Elytra Dive: all ' + N + ' rings over the Welloby spawn in ' + secs(lastMs) + ' s. welloby.com/elytra-dive'));
  W.nofly = true;
  W.gameState = () => ({ state, cur, n: N, rockets, burn, penalty, clean, pos: pos.slice(), vel: vel.slice(), speed: Math.hypot(vel[0], vel[1], vel[2]) * 20, start: startAt, rings: rings && rings.map(r => [r.x, r.y, r.z, r.ax]) });   // read by the tests
  const up = $('[data-t="up"]'); if (up) up.textContent = 'Rocket';
  addEventListener('load', showBest); if (W.ready) { plan(); paintRings(); }
})();
