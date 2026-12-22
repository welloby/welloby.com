/* The real Welloby spawn in the browser. Own small WebGL2 block renderer, no libraries; every texture is drawn by code.
   World data: media/world-near.bin.gz (320 x 256 x 272 blocks around 0,0 from the copy of 20 Dec 2026; 255 = air nobody can see)
   and media/world-far.bin.gz (the surface of the land out to 320 blocks). Nothing here talks to the game server. */
(() => {
  'use strict';
  const start = () => {
  const cv = document.querySelector('[data-world]'), root = document.documentElement;
  const api = window.W6 = { ok: false, ready: false, locked: false, touch: false, slot: 'cobblestone', stats: {}, pos: [0, 0, 0], idle: [0, 0], shake: 0, spawn: { x: -180.5, z: 120.5, yaw: 1.13, pitch: .4 } };
  if (!cv) return;
  /* failIfMajorPerformanceCaveat: a browser that would draw this without a graphics card gets no 3D at all (it would crawl) */
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  /* no 3D for: browsers without it, visitors who asked their browser to save data, very small devices. They keep the still picture. */
  const net = navigator.connection || {};
  if (!gl || !('DecompressionStream' in window) || net.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2)) { root.classList.add('no-world'); return; }
  api.ok = true;
  /* The box of real blocks and the far land around it. The homepage and Elytra Dive use the spawn box; a page can ask for
     another world with <html data-w6-dir="folder/name-" data-w6-box="blocks x, blocks z, spawn x in the box, spawn z in the box,
     far land from x, from z, far cells x, far cells z"> (Survive Spawn: the long strip west of spawn). */
  const BOX = (document.documentElement.getAttribute('data-w6-box') || '320,256,192,128,-320,-320,320,320').split(',').map(Number), WDIR = document.documentElement.getAttribute('data-w6-dir') || 'media/world-';
  const WX = BOX[0], WZ = BOX[1], H = 272, Y0 = 48, RX = BOX[2], RZ = BOX[3], FC = 2, FX0 = BOX[4], FZ0 = BOX[5], FNX = BOX[6], FNZ = BOX[7], FX1 = FX0 + FNX * FC, FZ1 = FZ0 + FNZ * FC, FOG = WX > 320 ? 260 : 470, CULL2 = (FOG + 30) ** 2 /* in the long world the land fades into the sky at 260 blocks, and nothing behind that is drawn */, CH = 32, CY = 34, NCX = WX / CH, NCZ = WZ / CH, NY = H / CY, DIM = [CH, CY, CH], SEAL = 255;
  const coarse = matchMedia('(pointer: coarse)').matches, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const fire = (n, d) => document.dispatchEvent(new CustomEvent('w6:' + n, { detail: d }));

  /* ---------- textures, drawn by code ---------- */
  const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const layers = [];
  const paint = (seed, fn) => { const d = new Uint8ClampedArray(1024), r = rng(seed); for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const c = fn(i, j, r), o = (j * 16 + i) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = c[3] == null ? 255 : c[3]; } layers.push(d); return layers.length - 1; };
  const sh = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const STY = {
    speck: c => (i, j, r) => sh(c, .86 + r() * .28),
    stone: c => (i, j, r) => { const v = r(); return sh(c, (j % 5 === 2 && v < .6 ? .84 : .92) + v * .16); },
    smooth: c => (i, j, r) => sh(c, (i === 0 || j === 0 ? .84 : .96) + r() * .07),
    cobble: c => { const P = [], q = rng(c[0] * 7 + c[1] + 3); for (let k = 0; k < 13; k++) P.push([q() * 16, q() * 16, .8 + q() * .4]); return (i, j, r) => { let a = 99, b = 99, id = 0; for (let k = 0; k < 13; k++) { const dx = Math.min(Math.abs(i - P[k][0]), 16 - Math.abs(i - P[k][0])), dy = Math.min(Math.abs(j - P[k][1]), 16 - Math.abs(j - P[k][1])), d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; id = k; } else if (d < b) b = d; } return sh(c, b - a < .9 ? .58 + r() * .08 : P[id][2] * (.92 + r() * .12)); }; },
    plank: c => (i, j, r) => sh(c, j % 4 === 3 ? .68 : (i + (j >> 2) * 5) % 16 === 0 ? .76 : .93 + r() * .1),
    brick: c => (i, j, r) => sh(c, j % 4 === 3 || (i + ((j >> 2) & 1) * 4) % 8 === 7 ? .64 : .9 + r() * .16),
    log: c => (i, j, r) => sh(c, (i % 4 === 1 ? .76 : .92) + r() * .14),
    leaf: c => (i, j, r) => { const v = r(); return sh(c, v < .22 ? .52 : .84 + v * .36); },
    bands: c => (i, j, r) => sh(c, .86 + ((j * 7 % 5) / 5) * .14 + r() * .08),
    obs: c => (i, j, r) => { const v = r(); return v > .9 ? [62, 40, 92] : v < .12 ? [10, 6, 16] : sh(c, .9 + v * .4); },
    ore: (c, o) => { const S = STY.stone(c); return (i, j, r) => { const b = S(i, j, r), k = Math.sin(i * 2.4 + j * 1.3) + Math.sin(i * .9 - j * 2.1); return k > 1.05 ? sh(o, .85 + r() * .3) : b; }; }
  };
  const DEF = {
    stone: ['stone', [125, 125, 125]], andesite: ['speck', [134, 135, 135]], diorite: ['speck', [186, 186, 188]], granite: ['speck', [150, 104, 86]], cobblestone: ['cobble', [128, 128, 128]], mossy_cobblestone: ['cobble', [106, 124, 96]],
    dirt: ['speck', [134, 96, 67]], gravel: ['speck', [131, 127, 126]], sand: ['speck', [219, 207, 163]], sandstone: ['bands', [216, 203, 155]], clay: ['speck', [160, 166, 179]], netherrack: ['speck', [111, 54, 53]], obsidian: ['obs', [24, 15, 38]],
    cobbled_deepslate: ['cobble', [80, 80, 84]], deepslate: ['bands', [80, 80, 84]], tuff: ['speck', [108, 109, 102]], basalt: ['log', [73, 73, 78]], smooth_basalt: ['speck', [72, 72, 78]], blackstone: ['cobble', [44, 38, 43]], end_stone: ['speck', [219, 222, 158]],
    oak_planks: ['plank', [162, 130, 78]], spruce_planks: ['plank', [114, 84, 48]], birch_planks: ['plank', [192, 175, 121]], cherry_planks: ['plank', [226, 178, 172]], crimson_planks: ['plank', [101, 48, 70]], acacia_planks: ['plank', [168, 90, 50]], mangrove_planks: ['plank', [117, 54, 48]],
    oak_log: ['log', [109, 85, 50]], birch_log: ['log', [216, 215, 210]], oak_leaves: ['leaf', [58, 98, 34]], birch_leaves: ['leaf', [84, 118, 58]], mangrove_leaves: ['leaf', [66, 100, 40]], moss_block: ['speck', [89, 109, 45]], ice: ['smooth', [150, 172, 222]],
    white_wool: ['speck', [233, 236, 236]], gray_wool: ['speck', [62, 68, 71]], light_gray_wool: ['speck', [142, 142, 134]], brown_wool: ['speck', [114, 71, 40]], black_wool: ['speck', [22, 22, 26]], soul_sand: ['speck', [81, 62, 50]],
    nether_bricks: ['brick', [46, 22, 27]], nether_wart_block: ['speck', [114, 4, 4]], tuff_bricks: ['brick', [98, 102, 95]], polished_tuff: ['smooth', [98, 104, 99]], polished_andesite: ['smooth', [132, 134, 133]], polished_granite: ['smooth', [154, 106, 89]],
    dripstone_block: ['speck', [134, 107, 92]], furnace: ['smooth', [112, 112, 112]], crafting_table: ['plank', [128, 90, 50]], bookshelf: ['plank', [150, 118, 70]], stone_bricks: ['brick', [122, 121, 122]], stone_brick: ['brick', [122, 121, 122]], cracked_stone_bricks: ['brick', [118, 117, 118]],
    deepslate_bricks: ['brick', [70, 70, 71]], deepslate_tiles: ['brick', [54, 54, 55]], polished_deepslate: ['smooth', [72, 72, 73]], polished_blackstone_bricks: ['brick', [48, 42, 49]], calcite: ['speck', [223, 224, 220]], white_terracotta: ['speck', [209, 178, 161]], end_stone_bricks: ['brick', [218, 224, 162]],
    coal_ore: ['ore', [125, 125, 125], [38, 38, 38]], iron_ore: ['ore', [125, 125, 125], [216, 175, 147]], copper_ore: ['ore', [125, 125, 125], [196, 110, 72]], lapis_ore: ['ore', [125, 125, 125], [36, 70, 180]]
  };
  let NAMES, CRACK; const XR = {}, ID = {}, TOP = new Uint8Array(256), SIDE = new Uint8Array(256), BOT = new Uint8Array(256), SOLID = new Uint8Array(256), OPQ = new Uint8Array(256), KIND = new Uint8Array(256), EMIT = new Uint8Array(256), COLOR = new Array(256).fill('#888');
  const buildBlocks = names => {
    NAMES = names.concat(['tnt']);
    const set = (id, t, s, b, kind) => { TOP[id] = t; SIDE[id] = s; BOT[id] = b; KIND[id] = kind; SOLID[id] = kind === 1 ? 1 : 0; OPQ[id] = kind === 1 ? 1 : 0; };
    NAMES.forEach((nm, id) => {
      ID[nm] = id; if (!id) return; const d = DEF[nm];
      if (nm === 'grass_block') { const dirt = STY.speck([134, 96, 67]), g = [92, 128, 54]; set(id, paint(11, STY.speck(g)), paint(12, (i, j, r) => j < 3 + (i * 7 % 3 === 0 ? 1 : 0) ? sh(g, .82 + r() * .3) : dirt(i, j, r)), paint(13, dirt), 1); COLOR[id] = 'rgb(92,128,54)'; }
      else if (nm === 'water') { const l = paint(21, (i, j, r) => [...sh([40, 46, 96], .88 + r() * .24), 215]); set(id, l, l, l, 2); COLOR[id] = '#282e60'; }
      else if (nm === 'nether_portal') { const l = paint(22, (i, j, r) => [...sh([120, 40, 215], .55 + Math.abs(Math.sin(i * .9 + j * .5)) * .7 + r() * .2), 210]); set(id, l, l, l, 2); EMIT[id] = 1; COLOR[id] = '#7828d7'; }
      else if (nm === 'magma_block') { const l = paint(23, STY.cobble([190, 84, 30])); set(id, l, l, l, 1); EMIT[id] = 1; COLOR[id] = '#be541e'; }
      else if (nm === 'tnt') { const red = [186, 44, 34]; set(id, paint(31, (i, j, r) => (i > 4 && i < 11 && j > 4 && j < 11) ? [40, 40, 40] : sh(red, .9 + r() * .2)), paint(32, (i, j, r) => j > 4 && j < 11 ? ((j === 5 || j === 10) ? [70, 70, 70] : ((j === 7 || j === 8) && i % 4 !== 0 && i > 1 && i < 14 ? [40, 40, 40] : [226, 220, 204])) : (i % 4 === 3 ? [120, 22, 16] : sh(red, .92 + r() * .16))), paint(33, STY.speck(red)), 1); COLOR[id] = '#ba2c22'; }
      else if (d) { const l = paint(id * 31 + 7, STY[d[0]](d[1], d[2])); set(id, l, l, l, 1); COLOR[id] = `rgb(${d[1]})`; }
      /* anything else (flowers, bushes, panes) is treated as air */
    });
    OPQ[SEAL] = 1;   // air that cannot be seen from outside: nothing is drawn towards it until somebody digs in
    const q = rng(99), rank = new Float32Array(256).fill(9);
    for (let w = 0; w < 8; w++) { let x = 7 + (q() * 2 | 0), y = 7 + (q() * 2 | 0), a = q() * 6.283; for (let k = 0; k < 11; k++) { if (x < 0 || y < 0 || x > 15 || y > 15) break; rank[y * 16 + x] = Math.min(rank[y * 16 + x], k / 11 + q() * .1); a += (q() - .5) * 1.3; x = Math.round(x + Math.cos(a)); y = Math.round(y + Math.sin(a)); } }
    for (const [nm, c] of [['coal_ore', [150, 150, 165]], ['iron_ore', [236, 190, 150]], ['copper_ore', [240, 128, 70]], ['lapis_ore', [70, 110, 255]]]) if (ID[nm]) XR[ID[nm]] = paint(700 + ID[nm], (i, j, r) => i === 0 || j === 0 || i === 15 || j === 15 ? c : sh(c, (i + j) % 4 === 0 ? .7 : .42 + r() * .1));
    CRACK = [0, 1, 2, 3].map(s => paint(900 + s, (i, j) => rank[j * 16 + i] < (s + 1) / 4 ? [14, 10, 16, 215] : [0, 0, 0, 0]));
  };

  /* ---------- world data ---------- */
  let vox, fh, ft;
  const gunzip = async url => {   // some servers unpack .gz files themselves, so look at the first two bytes before unpacking
    const r = await fetch(url); if (!r.ok) throw new Error(url); const raw = new Uint8Array(await r.arrayBuffer()); if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
    return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  };
  const farH = (wx, wz) => { const cx = (wx - FX0) >> 1, cz = (wz - FZ0) >> 1; return cx < 0 || cz < 0 || cx >= FNX || cz >= FNZ ? 40 : fh[cz * FNX + cx]; };
  const blockAt = (wx, wy, wz) => { const ly = wy - Y0; if (ly < 0) return 1; if (ly >= H) return 0; const lx = wx + RX, lz = wz + RZ; if (lx < 0 || lz < 0 || lx >= WX || lz >= WZ) return wy <= farH(wx, wz) ? 1 : 0; return vox[(ly * WZ + lz) * WX + lx]; };
  const inNear = (wx, wy, wz) => wy >= Y0 && wy < Y0 + H && wx >= -RX && wx < WX - RX && wz >= -RZ && wz < WZ - RZ;

  /* ---------- GL programs ---------- */
  const SUN = (() => { const v = [-1, .25, .45], l = Math.hypot(...v); return v.map(x => x / l); })();
  const SKY = `
const vec3 SUN=vec3(${SUN.map(v => v.toFixed(5)).join(',')});
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec3 sky(vec3 d){
  float h=d.y, az=dot(normalize(vec3(d.x,0.,d.z)+1e-5),normalize(vec3(SUN.x,0.,SUN.z)))*.5+.5;
  vec3 hor=mix(vec3(.27,.12,.24),vec3(1.,.42,.11),pow(az,2.2));
  vec3 mid=mix(vec3(.15,.075,.20),vec3(.74,.21,.16),pow(az,2.6));
  vec3 zen=vec3(.06,.042,.115);
  float up=max(h,0.);
  vec3 c=mix(zen,mid,pow(1.-up,1.9));
  c=mix(c,hor,pow(1.-up,5.5));
  return mix(c,hor*.55,smoothstep(0.,-.3,h));
}`;
  const prog = (vs, fs) => { const p = gl.createProgram(); [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, s]) => { const o = gl.createShader(t); gl.shaderSource(o, '#version 300 es\n' + s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const U = (p, ...n) => Object.fromEntries(n.map(k => [k, gl.getUniformLocation(p, 'u' + k)]));
  const pBlock = prog(`
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aAt;
uniform mat4 uPV; out vec3 vPos; out vec2 vUV; flat out float vLayer; flat out vec3 vN; flat out float vFlag;
const vec3 NRM[6]=vec3[6](vec3(1.,0.,0.),vec3(-1.,0.,0.),vec3(0.,1.,0.),vec3(0.,-1.,0.),vec3(0.,0.,1.),vec3(0.,0.,-1.));
void main(){ int a=int(aAt.y+.5), k=a&7; vec3 p=aPos; if((a&16)!=0&&k==2) p.y-=.12;
  vUV=k<2?vec2(p.z,-aPos.y):k<4?p.xz:vec2(p.x,-aPos.y); vN=NRM[k]; vLayer=aAt.x; vFlag=float(a>>3); vPos=p; gl_Position=uPV*vec4(p,1.); }`, `
precision highp float; precision highp sampler2DArray; precision highp sampler3D; precision highp sampler2DShadow;
uniform sampler2DArray uTex; uniform sampler3D uOcc; uniform sampler2DShadow uSh; uniform mat4 uLPV; uniform vec3 uEye; uniform float uTime, uX;
in vec3 vPos; in vec2 vUV; flat in float vLayer; flat in vec3 vN; flat in float vFlag; out vec4 o;` + SKY + `
void main(){
  vec4 t=texture(uTex,vec3(vUV,vLayer)); if(t.a<.02) discard;
  vec3 N=vN, rel=vPos-uEye; float dist=length(rel); int fl=int(vFlag+.5);
  float ndl=max(dot(N,SUN),0.), lit=0., c0;
  if(ndl>0.){ vec4 lp=uLPV*vec4(vPos+N*.32,1.); vec3 sc=lp.xyz*.5+.5; lit=(sc.x<=0.||sc.x>=1.||sc.y<=0.||sc.y>=1.||sc.z>=1.)?1.:texture(uSh,vec3(sc.xy,sc.z-.00025)); }
  vec3 q=(vPos+N*.5-vec3(-${RX}.,48.,-${RZ}.))/vec3(${WX}.,272.,${WZ}.);
  float occ=all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))?texture(uOcc,q.xzy).r:0.;
  float ao=1.-.74*occ;
  vec3 light=mix(vec3(.25,.205,.34),vec3(.56,.45,.62),N.y*.5+.5)*ao+vec3(1.75,.88,.42)*ndl*lit*(.4+.6*ao);
  if((fl&1)!=0) light=vec3(1.3,1.15,1.2); else light*=mix(1.,.22,uX);
  vec3 cellp=floor(vPos-N*.5); c0=.93+.14*hash(cellp.xz+cellp.y*17.3); vec3 c=t.rgb*light*c0; float a=t.a;
  if((fl&2)!=0){
    vec3 v=normalize(rel), r=reflect(v,vec3(0.,1.,0.)); r.y=abs(r.y);
    vec2 cell=floor(vPos.xz*4.); float wob=sin(cell.x*1.7+uTime*1.3)*sin(cell.y*2.3-uTime*.9);
    r=normalize(r+vec3(wob*.06,0.,wob*.05));
    float fr=pow(1.-max(-v.y,0.),3.);
    c=mix(vec3(.05,.055,.13)*(.55+.45*lit),sky(r),.22+.72*fr)+vec3(1.,.66,.36)*pow(max(dot(r,SUN),0.),260.)*lit*2.2; a=.88;
  }
  float fg=smoothstep(110.,${FOG}.,dist);
  if(fg>0.){ vec3 fd=normalize(vec3(rel.x,max(rel.y,0.)*.3+.02*dist,rel.z)); c=mix(c,sky(fd),fg); }
  o=vec4(c,a);
}`);
  const pSky = prog(`
out vec2 vN; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.; vN=p; gl_Position=vec4(p,1.,1.); }`, `
precision highp float; in vec2 vN; uniform vec3 uF,uR,uU; uniform vec2 uT; uniform float uTime; out vec4 o;` + SKY + `
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y); }
void main(){ vec3 d=normalize(uF+vN.x*uT.x*uR+vN.y*uT.y*uU); vec3 c=sky(d);
  float k=dot(d,SUN), az=dot(normalize(vec3(d.x,0.,d.z)+1e-5),normalize(vec3(SUN.x,0.,SUN.z)))*.5+.5;
  if(d.y>.1){ vec2 g=floor(vec2(atan(d.z,d.x)*110.,d.y*170.)); float st=hash(g); if(st>.993) c+=vec3(.8,.76,.9)*(st-.993)*110.*smoothstep(.1,.5,d.y)*(1.-smoothstep(.1,.8,az)); }
  if(d.y>.025){ vec2 uv=d.xz/d.y; vec2 g=floor(uv*vec2(7.,10.)+vec2(uTime*.07,0.));
    float n=vn(g*vec2(.11,.26))*.62+vn(g*vec2(.33,.6)+7.)*.38; float cl=step(.6,n)*smoothstep(.025,.11,d.y)*(1.-smoothstep(.55,.95,d.y));
    vec3 cc=mix(vec3(.24,.115,.23),vec3(1.,.50,.20),pow(az,1.8)); cc=mix(cc,vec3(1.,.78,.5),pow(max(k,0.),8.)*.6);
    c=mix(c,cc,cl*(.25+.45*az+.2*step(.72,n))); }
  if(k>0.){ vec3 rt=normalize(cross(SUN,vec3(0.,1.,0.))), up=cross(rt,SUN); vec2 q=vec2(dot(d,rt),dot(d,up))/k; float m=max(abs(q.x),abs(q.y)); if(m<.058) c=mix(vec3(1.,.93,.68),vec3(1.,.74,.36),smoothstep(.03,.058,m)); c+=vec3(1.,.45,.15)*pow(k,22.)*.5; }
  o=vec4(c,1.); }`);
  const pLine = prog(`layout(location=0) in vec3 aPos; uniform mat4 uPV; void main(){ gl_Position=uPV*vec4(aPos,1.); gl_Position.z-=.0006*gl_Position.w; }`, `precision mediump float; uniform vec4 uC; out vec4 o; void main(){ o=uC; }`);
  const pShadow = prog(`layout(location=0) in vec3 aPos; uniform mat4 uLPV; void main(){ gl_Position=uLPV*vec4(aPos,1.); }`, `precision mediump float; void main(){}`);
  const uB = U(pBlock, 'PV', 'Eye', 'Tex', 'Occ', 'Sh', 'LPV', 'Time', 'X'), uS = U(pSky, 'F', 'R', 'U', 'T', 'Time'), uL = U(pLine, 'PV', 'C'), uD = U(pShadow, 'LPV');
  gl.useProgram(pBlock); gl.uniform1i(uB.Tex, 0); gl.uniform1i(uB.Occ, 1); gl.uniform1i(uB.Sh, 2);

  /* the sun sees the world from far away: its picture of who is in front gives the shadows */
  const LPV = new Float32Array(16);
  (() => {
    const r = [SUN[2], 0, -SUN[0]], rl = Math.hypot(...r); r.forEach((v, i) => r[i] = v / rl); const u = [SUN[1] * r[2] - SUN[2] * r[1], SUN[2] * r[0] - SUN[0] * r[2], SUN[0] * r[1] - SUN[1] * r[0]], f = SUN.map(v => -v);
    const mm = [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9]];
    for (const x of [FX0, FX1]) for (const y of [40, 330]) for (const z of [FZ0, FZ1]) [r, u, f].forEach((a, i) => { const v = a[0] * x + a[1] * y + a[2] * z; mm[i][0] = Math.min(mm[i][0], v); mm[i][1] = Math.max(mm[i][1], v); });
    const c = mm.map(m => (m[0] + m[1]) / 2), h = mm.map(m => (m[1] - m[0]) / 2);
    LPV.set([r[0] / h[0], u[0] / h[1], f[0] / h[2], 0, r[1] / h[0], u[1] / h[1], f[1] / h[2], 0, r[2] / h[0], u[2] / h[1], f[2] / h[2], 0, -c[0] / h[0], -c[1] / h[1], -c[2] / h[2], 1]);
  })();
  const SH = Math.min(coarse ? 2048 : 4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)), shTex = gl.createTexture(), shFbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, shTex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  let shDirty = true, shAt = 0;

  const skyVao = gl.createVertexArray(), lineVao = gl.createVertexArray(), lineBuf = gl.createBuffer();
  gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, 72 * 4, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  const upload = m => {   // m = {p: positions, a: [texture layer, flags] per corner, i: triangles} -> buffers on the graphics card
    if (!m.i.length) return null; const vao = gl.createVertexArray(), b = [gl.createBuffer(), gl.createBuffer(), gl.createBuffer()], big = m.p.length / 3 > 65535; gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, b[0]); gl.bufferData(gl.ARRAY_BUFFER, new Int16Array(m.p), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b[1]); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(m.a), gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b[2]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(m.i) : new Uint16Array(m.i), gl.STATIC_DRAW);
    gl.bindVertexArray(null); return { vao, b, n: m.i.length, t: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, g: m.g || null, sz: big ? 4 : 2 };
  };
  const free = g => { if (!g) return; gl.deleteVertexArray(g.vao); g.b.forEach(x => gl.deleteBuffer(x)); };
  const blank = () => ({ p: [], a: [], i: [] });

  /* ---------- meshing: neighbouring faces of the same kind are merged into one rectangle ---------- */
  const quad = (out, d, s, B, w, h, layer, at) => {   // B = corner; w along axis u, h along axis v; at = side (0..5) + 8 glowing + 16 water
    const u = (d + 1) % 3, v = (d + 2) % 3, base = out.p.length / 3, c = [B[0], B[1], B[2]];
    for (let k = 0; k < 4; k++) { c[u] = B[u] + (k === 1 || k === 2 ? w : 0); c[v] = B[v] + (k > 1 ? h : 0); out.p.push(c[0], c[1], c[2]); out.a.push(layer, at); }
    if (s > 0) out.i.push(base, base + 1, base + 2, base, base + 2, base + 3); else out.i.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };
  const meshChunk = (cx, cy, cz) => {
    const ox = cx * CH, oy = cy * CY, oz = cz * CH, out = [blank(), blank()], p = [0, 0, 0], q = [0, 0, 0];
    let some = false; scan0: for (let y = oy; y < oy + CY; y++) for (let z = oz; z < oz + CH; z++) { const o = (y * WZ + z) * WX + ox; for (let x = 0; x < CH; x++) if (KIND[vox[o + x]]) { some = true; break scan0; } }
    if (!some) return out;
    out[0].g = []; out[1].g = [];   // where the faces of each of the six directions start: -x +x -y +y -z +z
    const get = (x, y, z) => { y += oy; if (y < 0) return 1; if (y >= H) return 0; const gx = ox + x, gz = oz + z; if (gx < 0 || gz < 0 || gx >= WX || gz >= WZ) return y + Y0 <= farH(gx - RX, gz - RZ) ? 1 : 0; return vox[(y * WZ + gz) * WX + gx]; };
    for (let d = 0; d < 3; d++) {
      const u = (d + 1) % 3, v = (d + 2) % 3, nu = DIM[u], nv = DIM[v], mask = new Int32Array(nu * nv);
      for (let s = -1; s <= 1; s += 2) {
        out[0].g.push(out[0].i.length); out[1].g.push(out[1].i.length);
        const nrm = d * 2 + (s > 0 ? 0 : 1);
        for (p[d] = 0; p[d] < DIM[d]; p[d]++) {
          let any = false, n = 0;
          for (p[v] = 0; p[v] < nv; p[v]++) for (p[u] = 0; p[u] < nu; p[u]++, n++) {
            const b = get(p[0], p[1], p[2]); let m = 0;
            if (b && KIND[b]) {
              q[0] = p[0]; q[1] = p[1]; q[2] = p[2]; q[d] += s; const nb = get(q[0], q[1], q[2]);
              if (KIND[b] === 1) { if (!OPQ[nb]) m = 1 + (d === 1 ? (s > 0 ? TOP[b] : BOT[b]) : SIDE[b]) + (EMIT[b] ? 512 : 0); }
              else if (!KIND[nb] && nb !== SEAL) m = 1 + SIDE[b] + 1024 + (EMIT[b] ? 512 : 2048);
            }
            mask[n] = m; if (m) any = true;
          }
          if (!any) continue;
          for (let j = 0; j < nv; j++) for (let i = 0; i < nu;) {
            const m = mask[j * nu + i]; if (!m) { i++; continue; }
            let w = 1; while (i + w < nu && mask[j * nu + i + w] === m) w++;
            let h = 1; scan: for (; j + h < nv; h++) for (let k = 0; k < w; k++) if (mask[(j + h) * nu + i + k] !== m) break scan;
            for (let l = 0; l < h; l++) for (let k = 0; k < w; k++) mask[(j + l) * nu + i + k] = 0;
            const B = [0, 0, 0]; B[d] = p[d] + (s > 0 ? 1 : 0); B[u] = i; B[v] = j; B[0] += ox - RX; B[1] += Y0 + oy; B[2] += oz - RZ;
            quad(out[m & 1024 ? 1 : 0], d, s, B, w, h, (m - 1) & 511, nrm + (m & 512 ? 8 : 0) + (m & 2048 ? 16 : 0));
            i += w;
          }
        }
      }
    }
    out[0].g.push(out[0].i.length); out[1].g.push(out[1].i.length);
    return out;
  };
  const meshFar = () => {   // the land beyond the 256 block square: tops and the steps between them
    const out = [blank(), blank()], grass = ID.grass_block, N4 = [[1, 0, 0, 1], [-1, 0, 0, -1], [0, 1, 2, 1], [0, -1, 2, -1]];
    for (let cz = 0; cz < FNZ; cz++) for (let cx = 0; cx < FNX; cx++) {
      const wx = cx * FC + FX0, wz = cz * FC + FZ0; if (wx >= -RX && wx + FC <= WX - RX && wz >= -RZ && wz + FC <= WZ - RZ) continue;
      const i = cz * FNX + cx, h = fh[i]; let t = ft[i]; if (!KIND[t]) t = grass;
      const tr = KIND[t] === 2 ? 1 : 0;
      quad(out[tr], 1, 1, [wx, h + 1, wz], FC, FC, TOP[t], 2 + (tr ? 16 : 0));
      if (tr) continue;
      for (const [dx, dz, d, s] of N4) {
        const nx = cx + dx, nz = cz + dz, hn = nx < 0 || nz < 0 || nx >= FNX || nz >= FNZ ? 40 : fh[nz * FNX + nx]; if (hn >= h) continue;
        const B = [wx + (dx > 0 ? FC : 0), hn + 1, wz + (dz > 0 ? FC : 0)];
        if (d === 0) quad(out[0], 0, s, B, h - hn, FC, SIDE[t], s > 0 ? 0 : 1); else quad(out[0], 2, s, B, FC, h - hn, SIDE[t], s > 0 ? 4 : 5);
      }
    }
    return out;
  };
  const chunks = new Array(NCX * NCZ * NY).fill(null); let far = [null, null], quads = 0;
  const buildChunk = k => { const cx = k % NCX, cz = ((k / NCX) | 0) % NCZ, cy = (k / (NCX * NCZ)) | 0, old = chunks[k], m = meshChunk(cx, cy, cz); if (old) { free(old[0]); free(old[1]); quads -= old.q; } const q = (m[0].i.length + m[1].i.length) / 6; chunks[k] = [upload(m[0]), upload(m[1])]; chunks[k].q = q; chunks[k].c = [cx * CH + 16 - RX, cy * CY + 17 + Y0, cz * CH + 16 - RZ]; quads += q; shDirty = true; };

  /* ---------- soft corner shading: the graphics card gets a copy of where the solid blocks are ---------- */
  let occTex = null; const ob = [1e9, 1e9, 1e9, -1, -1, -1];
  const occInit = () => {
    const o = new Uint8Array(vox.length); for (let i = 0; i < o.length; i++) o[i] = OPQ[vox[i]] ? 255 : 0;
    occTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, occTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, WX, WZ, H, 0, gl.RED, gl.UNSIGNED_BYTE, o);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
  };
  const occFlush = () => {
    if (ob[3] < 0) return; const w = ob[3] - ob[0] + 1, d = ob[4] - ob[1] + 1, h = ob[5] - ob[2] + 1, o = new Uint8Array(w * d * h); let n = 0;
    for (let y = ob[1]; y <= ob[4]; y++) for (let z = ob[2]; z <= ob[5]; z++) { const b = (y * WZ + z) * WX; for (let x = ob[0]; x <= ob[3]; x++) o[n++] = OPQ[vox[b + x]] ? 255 : 0; }
    gl.bindTexture(gl.TEXTURE_3D, occTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage3D(gl.TEXTURE_3D, 0, ob[0], ob[2], ob[1], w, h, d, gl.RED, gl.UNSIGNED_BYTE, o);
    ob[0] = ob[1] = ob[2] = 1e9; ob[3] = ob[4] = ob[5] = -1;
  };

  /* ---------- the player ---------- */
  const P = { x: 0, y: 100, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, ground: false, fly: false, peak: 0, wet: false };
  const hitAt = (x, y, z) => { for (let by = Math.floor(y); by <= Math.floor(y + 1.79); by++) for (let bx = Math.floor(x - .3); bx <= Math.floor(x + .3); bx++) for (let bz = Math.floor(z - .3); bz <= Math.floor(z + .3); bz++) if (SOLID[blockAt(bx, by, bz)]) return true; return false; };
  const keys = {}; let lastSpace = 0, look = [0, 0];
  const step = dt => {
    if (api.hold) { api.hold(dt, P); return; }   // a mini-game moves the visitor itself (the gliding game)
    const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + (api.joy ? -api.joy[1] : 0), s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + (api.joy ? api.joy[0] : 0), run = keys.KeyE;
    const feet = blockAt(Math.floor(P.x), Math.floor(P.y + .4), Math.floor(P.z)); P.wet = KIND[feet] === 2 && !EMIT[feet];
    const sp = P.fly ? (run ? 30 : 13) : P.wet ? 2.6 : (run ? 5.8 : 4.4), n = Math.max(1, Math.hypot(f, s)), sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    const wx = (f * sy + s * cy) / n * sp, wz = (-f * cy + s * sy) / n * sp, k = Math.min(1, dt * (P.fly ? 8 : P.ground ? 14 : 3));
    P.vx += (wx - P.vx) * k; P.vz += (wz - P.vz) * k;
    if (P.fly) { const up = (keys.Space ? 1 : 0) - (keys.ShiftLeft || keys.ShiftRight ? 1 : 0); P.vy += (up * (run ? 18 : 10) - P.vy) * Math.min(1, dt * 10); }
    else if (P.wet) { P.vy = Math.max(-2.4, P.vy - 7 * dt); if (keys.Space) P.vy = 3.2; P.peak = P.y; }
    else { P.vy = Math.max(-56, P.vy - 30 * dt); if (keys.Space && P.ground) P.vy = 8.6; }
    let blocked = false; const wasGround = P.ground; P.ground = false;
    P.y += P.vy * dt; if (hitAt(P.x, P.y, P.z)) { P.y -= P.vy * dt; if (P.vy < 0) { P.ground = true; if (P.fly && !keys.Space) P.fly = false; } P.vy = 0; }
    P.x += P.vx * dt; if (hitAt(P.x, P.y, P.z)) { P.x -= P.vx * dt; P.vx = 0; blocked = true; }
    P.z += P.vz * dt; if (hitAt(P.x, P.y, P.z)) { P.z -= P.vz * dt; P.vz = 0; blocked = true; }
    if (blocked && (P.ground || wasGround) && !P.fly && (f || s) && !hitAt(P.x, P.y + 1.05, P.z)) P.vy = 8.6;   // step up by itself, the ground here is rough
    if (P.y < Y0 + 1) { P.y = Y0 + 1; P.vy = 0; P.ground = true; }
    if (P.fly || P.y > P.peak) P.peak = P.y;
    if (P.ground && !wasGround) { const fall = P.peak - P.y; P.peak = P.y; if (fall > 3) fire('land', { fall }); if (fall > 23) { api.stats.deaths = (api.stats.deaths || 0) + 1; fire('death', { fall: Math.round(fall) }); } }
    if (P.ground) P.peak = P.y;
    P.x = clamp(P.x, FX0 + 4, FX1 - 4); P.z = clamp(P.z, FZ0 + 4, FZ1 - 4); P.y = Math.min(P.y, 420);
  };

  /* ---------- pointing at blocks, breaking and placing ---------- */
  let target = null, mining = 0, lmb = false, crack = null, crackKey = ''; const tnts = [];
  const dirOf = (yaw, pitch) => [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw)];
  const ray = (o, d, max) => {
    let x = Math.floor(o[0]), y = Math.floor(o[1]), z = Math.floor(o[2]); const st = [d[0] > 0 ? 1 : -1, d[1] > 0 ? 1 : -1, d[2] > 0 ? 1 : -1], td = d.map(v => Math.abs(1 / (v || 1e-9)));
    const tm = [(d[0] > 0 ? x + 1 - o[0] : o[0] - x) * td[0], (d[1] > 0 ? y + 1 - o[1] : o[1] - y) * td[1], (d[2] > 0 ? z + 1 - o[2] : o[2] - z) * td[2]]; let n = [0, 0, 0], t = 0;
    while (t <= max) { const b = blockAt(x, y, z); if (b && KIND[b] === 1) return { x, y, z, n, b, t }; const a = tm[0] < tm[1] ? (tm[0] < tm[2] ? 0 : 2) : (tm[1] < tm[2] ? 1 : 2); t = tm[a]; tm[a] += td[a]; n = [0, 0, 0]; n[a] = -st[a]; if (a === 0) x += st[0]; else if (a === 1) y += st[1]; else z += st[2]; }
    return null;
  };
  const dirty = new Set(), unseal = [], N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const keyOf = (lx, ly, lz) => lx < 0 || ly < 0 || lz < 0 || lx >= WX || ly >= H || lz >= WZ ? -1 : (((ly / CY) | 0) * NCZ + (lz >> 5)) * NCX + (lx >> 5);
  const mark = (lx, ly, lz) => {
    dirty.add(keyOf(lx, ly, lz)); for (const n of N6) { const k = keyOf(lx + n[0], ly + n[1], lz + n[2]); if (k >= 0) dirty.add(k); }
    if (lx < ob[0]) ob[0] = lx; if (ly < ob[1]) ob[1] = ly; if (lz < ob[2]) ob[2] = lz; if (lx > ob[3]) ob[3] = lx; if (ly > ob[4]) ob[4] = ly; if (lz > ob[5]) ob[5] = lz;
  };
  const open = (lx, ly, lz) => { for (const n of N6) { const ax = lx + n[0], ay = ly + n[1], az = lz + n[2]; if (keyOf(ax, ay, az) >= 0 && vox[(ay * WZ + az) * WX + ax] === SEAL) unseal.push(ax, ay, az); } };
  const setBlock = (x, y, z, id) => { if (!inNear(x, y, z)) return false; const lx = x + RX, ly = y - Y0, lz = z + RZ, o = (ly * WZ + lz) * WX + lx; if (api.undo && !api.undo.has(o)) api.undo.set(o, vox[o]); vox[o] = id; mark(lx, ly, lz); if (!OPQ[id]) open(lx, ly, lz); return true; };
  const flush = () => {   // a dug-open cave becomes real air again, a part every frame; then the changed pieces are built again, nearest first
    let n = 0; while (unseal.length && n < 30000) { const lz = unseal.pop(), ly = unseal.pop(), lx = unseal.pop(), o = (ly * WZ + lz) * WX + lx; if (vox[o] !== SEAL) continue; vox[o] = 0; n++; mark(lx, ly, lz); open(lx, ly, lz); }
    occFlush(); if (!dirty.size) return; const list = [];
    for (const k of dirty) { if (!chunks[k]) { dirty.delete(k); continue; } const c = chunks[k].c; list.push([Math.abs(c[0] - P.x) + Math.abs(c[1] - P.y) + Math.abs(c[2] - P.z), k]); }
    list.sort((a, b) => a[0] - b[0]); const t = performance.now(); for (let i = 0; i < list.length; i++) { buildChunk(list[i][1]); dirty.delete(list[i][1]); if (performance.now() - t > 3) break; }
  };
  const breakBlock = t => { if (setBlock(t.x, t.y, t.z, 0)) { api.stats.broken = (api.stats.broken || 0) + 1; fire('break', { color: COLOR[t.b], name: NAMES[t.b] }); } };
  const placeBlock = () => {
    if (!target) return; const x = target.x + target.n[0], y = target.y + target.n[1], z = target.z + target.n[2], id = ID[api.slot]; if (!id || !inNear(x, y, z)) return;
    const was = blockAt(x, y, z); if (KIND[was] === 1) return; setBlock(x, y, z, id); if (hitAt(P.x, P.y, P.z)) { setBlock(x, y, z, was); return; }
    api.stats.placed = (api.stats.placed || 0) + 1; fire('place', { name: api.slot, color: COLOR[id] }); if (api.slot === 'tnt') tnts.push({ x, y, z, t: 1.9 });
  };
  const explode = b => {
    if (blockAt(b.x, b.y, b.z) !== ID.tnt) return; const r = b.r || 4.6; let n = 0;
    for (let y = Math.ceil(b.y - r); y <= b.y + r; y++) for (let x = Math.ceil(b.x - r); x <= b.x + r; x++) for (let z = Math.ceil(b.z - r); z <= b.z + r; z++) { const d = Math.hypot(x - b.x, y - b.y, z - b.z), id = blockAt(x, y, z); if (d <= r - (Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * .5 + .5) * 1.3 && id && id !== SEAL && id !== ID.obsidian && setBlock(x, y, z, 0)) { n++; if (id === ID.tnt && d > 0) tnts.push({ x, y, z, t: .25 + Math.random() * .3 }); } }
    const dx = P.x - b.x - .5, dy = P.y + .9 - b.y - .5, dz = P.z - b.z - .5, d = Math.hypot(dx, dy, dz); if (d < 10) { const k = (10 - d) * 2 / (d || 1); P.vx += dx * k; P.vy += dy * k + 5; P.vz += dz * k; P.ground = false; }
    api.shake = Math.max(api.shake, clamp(1.4 - d / 22, 0, 1)); api.stats.boom = (api.stats.boom || 0) + 1; fire('boom', { blocks: n, near: d });
  };

  /* ---------- camera maths ---------- */
  const PV = new Float32Array(16); let cam = { e: [0, 0, 0], f: [0, 0, -1], r: [1, 0, 0], u: [0, 1, 0], tx: 1, ty: 1 };
  const setCam = (yaw, pitch, fov) => {
    const e = [P.x, P.y + 1.62, P.z], f = dirOf(yaw, pitch), r = [Math.cos(yaw), 0, Math.sin(yaw)], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const a = cv.width / cv.height, t = 1 / Math.tan(fov / 2), N = .08, F = 1000, A = (F + N) / (N - F), Bz = 2 * F * N / (N - F), dr = -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), du = -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), df = f[0] * e[0] + f[1] * e[1] + f[2] * e[2], sx = t / a;
    PV.set([sx * r[0], t * u[0], -A * f[0], f[0], sx * r[1], t * u[1], -A * f[1], f[1], sx * r[2], t * u[2], -A * f[2], f[2], sx * dr, t * du, A * df + Bz, -df]);
    cam = { e, f, r, u, tx: a / t, ty: 1 / t };
  };
  api.project = (x, y, z) => { const w = PV[3] * x + PV[7] * y + PV[11] * z + PV[15]; if (w <= .05) return null; return [((PV[0] * x + PV[4] * y + PV[8] * z + PV[12]) / w + 1) / 2, (1 - (PV[1] * x + PV[5] * y + PV[9] * z + PV[13]) / w) / 2, w]; };
  api.visible = (x, y, z) => { const d = [x - cam.e[0], y - cam.e[1], z - cam.e[2]], L = Math.hypot(...d); if (L < 1) return true; return !ray(cam.e, d.map(v => v / L), Math.min(L - .7, 300)); };

  /* ---------- drawing ---------- */
  let tex = null, running = false, visible = true, last = 0, fpsN = 0, fpsT = 0, time = 0, q = 1, slow = 0, skip = false, paused = false;
  let vs = 16.7, rafAt = 0, drawAt = 0, ema = 16.7, evalAt = 0, upAt = 0, upWait = 4000, raisedAt = -1e9;
  /* how long the graphics card really works on one picture, where the browser can tell (it answers a few pictures later) */
  const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); let tqRun = null, tqOpen = false, gpu = 0;
  const size = () => { let d = Math.min(devicePixelRatio || 1, coarse ? 1.25 : 1.5); const px = cv.clientWidth * cv.clientHeight * d * d, cap = coarse ? 1.3e6 : 2.3e6; if (px > cap) d *= Math.sqrt(cap / px); d *= q; const w = Math.max(2, Math.round(cv.clientWidth * d)), h = Math.max(2, Math.round(cv.clientHeight * d)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } };
  const cube = (x, y, z) => { const a = [], e = .004, x0 = x - e, y0 = y - e, z0 = z - e, x1 = x + 1 + e, y1 = y + 1 + e, z1 = z + 1 + e, C = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]; [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([i, j]) => a.push(...C[i], ...C[j])); return new Float32Array(a); };
  /* only the pieces in view are drawn, nearest first: what stands in front hides the rest before it costs anything */
  const vis = [], visD = new Float32Array(NCX * NCZ * NY), overlays = new Map();
  const inView = () => {
    vis.length = 0; const e = cam.e, f = cam.f, r = cam.r, u = cam.u, R = 30, kx = R * Math.hypot(1, cam.tx), ky = R * Math.hypot(1, cam.ty);
    for (let k = 0; k < chunks.length; k++) {
      const c = chunks[k]; if (!c || (!c[0] && !c[1])) continue; const o = c.c, x = o[0] - e[0], y = o[1] - e[1], z = o[2] - e[2], dz = x * f[0] + y * f[1] + z * f[2];
      if (dz < -R || Math.abs(x * r[0] + y * r[1] + z * r[2]) - dz * cam.tx > kx || Math.abs(x * u[0] + y * u[1] + z * u[2]) - dz * cam.ty > ky) continue;
      const d2 = x * x + y * y + z * z; if (d2 > CULL2) continue; visD[k] = d2; vis.push(k);
    }
    vis.sort((a, b) => visD[a] - visD[b]);
  };
  const one = m => { if (m) { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.t, 0); } };
  /* a piece of the world keeps its faces sorted by the way they look (-x +x -y +y -z +z). Faces that look away from the eye are
     never seen, so they are not even sent: about half of everything */
  const md = gl.getExtension('WEBGL_multi_draw'), mdC = new Int32Array(6), mdO = new Int32Array(6);
  const part = (m, o) => {
    if (!m) return; if (!m.g) return one(m);
    const e = cam.e, bx = e[0] - o[0], by = e[1] - o[1], bz = e[2] - o[2], g = m.g, on = [bx < 16, bx > -16, by < 17, by > -17, bz < 16, bz > -16];
    let n = 0; for (let i = 0; i < 6; i++) { if (!on[i] || g[i + 1] === g[i]) continue; let j = i; while (j < 5 && on[j + 1]) j++; if (g[j + 1] > g[i]) { mdC[n] = g[j + 1] - g[i]; mdO[n] = g[i] * m.sz; n++; } i = j; }
    if (!n) return; gl.bindVertexArray(m.vao);
    if (n === 1) gl.drawElements(gl.TRIANGLES, mdC[0], m.t, mdO[0]); else if (md) md.multiDrawElementsWEBGL(gl.TRIANGLES, mdC, 0, m.t, mdO, 0, n); else for (let i = 0; i < n; i++) gl.drawElements(gl.TRIANGLES, mdC[i], m.t, mdO[i]);
  };
  const drawGeo = (g, cull) => {
    if (!cull) { for (const c of chunks) if (c) one(c[g]); one(far[g]); return; }
    if (g === 0) { for (let i = 0; i < vis.length; i++) { const c = chunks[vis[i]]; part(c[0], c.c); } for (const m of overlays.values()) one(m); one(far[0]); }
    else { one(far[1]); for (let i = vis.length - 1; i >= 0; i--) { const c = chunks[vis[i]]; part(c[1], c.c); } }   // see-through things: farthest first
  };
  const shadowPass = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFbo); gl.viewport(0, 0, SH, SH); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); gl.useProgram(pShadow); gl.uniformMatrix4fv(uD.LPV, false, LPV); drawGeo(0, false); gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };
  const draw = now => {
    if (!running) return; requestAnimationFrame(draw);
    const tick = now - rafAt; rafAt = now; if (tick > 2 && tick < 50) vs += (tick < vs ? .25 : .02) * (tick - vs);   // how often this screen shows a new picture
    if (!visible || paused) { last = now; fpsN = 0; fpsT = now; drawAt = now; return; }
    /* a phone that is only showing the view (nobody inside) draws every second frame, to save its battery */
    if (coarse && !api.touch && (skip = !skip)) return;
    /* a fast screen (144 or 240 pictures a second) asks for more pictures than a laptop can draw; they then pile up and the page
       stalls for half a second at a time. So it draws in an even beat the graphics card can keep: its real time for one picture
       plus some air, and never more than 120 a second. Where the browser cannot tell that time, a fast screen gets 60 a second. */
    if (tqRun && !tqOpen && gl.getQueryParameter(tqRun, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(tq.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(tqRun, gl.QUERY_RESULT) / 1e6; if (ms < 200) gpu = gpu ? gpu + (ms - gpu) * .2 : ms; }
      gl.deleteQuery(tqRun); tqRun = null;
    }
    const beat = gpu ? Math.max(7.4, gpu * 1.2 + 1.5) : vs < 12 ? 15.6 : 7.4; if (now - drawAt < beat - vs * .25) return;
    const gap = now - drawAt; drawAt = now; if (gap < 250) ema += (gap - ema) * .06;
    if (now - last > 400) { fpsN = 0; fpsT = now; ema = 16.7; }   // the tab was away: do not count that as a slow frame
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; if (!still) time += dt; fpsN++;
    /* steady speed: when the pictures come slower than 60 a second it draws a little fewer pixels, and tries more again when there is room */
    if (api.ready && now - evalAt > 500) {
      evalAt = now; const slowAt = Math.max(17.6, vs * 1.25), fastAt = Math.max(11.6, vs * 1.08);
      if (gpu) {   // the real time is known: keep one picture between 8.5 and 12.5 thousandths of a second
        if (gpu > 12.5 && q > .5) { q = Math.max(.5, q * .9); gpu *= .88; evalAt = now + 400; } else if (gpu < 8.5 && q < 1 && ema < slowAt) { q = Math.min(1, q / .9); gpu *= 1.12; evalAt = now + 400; }
      } else if (ema > slowAt && q > .5) { if (now - raisedAt < 3000) upWait = Math.min(upWait * 2, 120000); q = Math.max(.5, q * .88); upAt = now + upWait; evalAt = now + 500; }
      else if (ema < fastAt && q < 1 && now > upAt) { q = Math.min(1, q / .88); raisedAt = now; upAt = now + upWait; evalAt = now + 500; }
      api.stats.q = q; api.stats.ms = Math.round(ema * 10) / 10; api.stats.hz = Math.round(1000 / vs); api.stats.gpu = Math.round(gpu * 10) / 10;
    }
    if (now - fpsT > 1000) {
      const fps = api.stats.fps = Math.round(fpsN * 1000 / (now - fpsT)); fpsN = 0; fpsT = now;
      /* a device that stays far too slow even with half the pixels: stop and leave the last picture standing */
      const need = coarse && !api.touch ? 13 : 26;
      if (api.ready && fps < need) { if (++slow >= 2) { slow = 0; if (q > .5) q = Math.max(.5, q * .7); else giveUp(); api.stats.q = q; } } else slow = 0;
    }
    size(); const play = api.locked || api.touch;
    if (play) { const n = Math.max(1, Math.ceil(dt / .008)); for (let i = 0; i < n; i++) step(dt / n); }
    for (let i = tnts.length - 1; i >= 0; i--) { tnts[i].t -= dt; if (tnts[i].t <= 0) { const b = tnts[i]; tnts.splice(i, 1); explode(b); } }
    let yaw = P.yaw, pitch = P.pitch;
    if (!play) { look[0] += (api.idle[0] - look[0]) * .05; look[1] += (api.idle[1] - look[1]) * .05; yaw += look[0] * .55 + Math.sin(time * .13) * .05; pitch -= look[1] * .25 - Math.sin(time * .1) * .015; }
    if (still) api.shake = 0; if (api.shake > .003) { yaw += (Math.random() - .5) * .09 * api.shake; pitch += (Math.random() - .5) * .09 * api.shake; api.shake *= Math.pow(.02, dt); }
    setCam(yaw, pitch, 72 * Math.PI / 180 * (P.fly && (keys.KeyE) ? 1.1 : 1));
    target = play ? ray(cam.e, cam.f, 5.5) : null;
    if (lmb && target) { mining += dt / .34; if (mining >= 1) { breakBlock(target); mining = 0; target = null; } } else mining = 0;
    api.mining = mining; flush();
    if (tq && !tqRun && gap < 60) { tqRun = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, tqRun); tqOpen = true; }
    if (shDirty && now - shAt > 500) { shadowPass(); shDirty = false; shAt = now; }
    inView();
    gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE);
    gl.useProgram(pBlock); gl.uniformMatrix4fv(uB.PV, false, PV); gl.uniformMatrix4fv(uB.LPV, false, LPV); gl.uniform3fv(uB.Eye, cam.e); gl.uniform1f(uB.Time, time); gl.uniform1f(uB.X, xray ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, occTex); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shTex);
    drawGeo(0, true);
    /* the sky comes after the blocks and only where no block stands, so the covered part of it costs nothing */
    gl.disable(gl.CULL_FACE); gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
    gl.useProgram(pSky); gl.uniform3fv(uS.F, cam.f); gl.uniform3fv(uS.R, cam.r); gl.uniform3fv(uS.U, cam.u); gl.uniform2f(uS.T, cam.tx, cam.ty); gl.uniform1f(uS.Time, time); gl.bindVertexArray(skyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS); gl.useProgram(pBlock);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE); drawGeo(1, true);
    if (xray && oreMesh) { gl.disable(gl.BLEND); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniform1f(uB.X, 0); gl.enable(gl.CULL_FACE); gl.bindVertexArray(oreMesh.vao); gl.drawElements(gl.TRIANGLES, oreMesh.n, oreMesh.t, 0); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.depthMask(false); }
    if (target && mining > .02) {   // cracks on the block being broken
      const st = Math.min(3, (mining * 4) | 0), key = target.x + ',' + target.y + ',' + target.z + ',' + st;
      if (key !== crackKey) { free(crack); const m = blank(); for (let d = 0; d < 3; d++) for (const s of [1, -1]) { const B = [target.x, target.y, target.z]; if (s > 0) B[d]++; quad(m, d, s, B, 1, 1, CRACK[st], d * 2 + (s > 0 ? 0 : 1)); } crack = upload(m); crackKey = key; }
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); gl.bindVertexArray(crack.vao); gl.drawElements(gl.TRIANGLES, crack.n, crack.t, 0); gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.depthMask(true);
    const boxes = tnts.filter(t => (t.t * 7 | 0) % 2 === 0).map(t => [t.x, t.y, t.z, [1, 1, 1, 1]]); if (target) boxes.push([target.x, target.y, target.z, [0, 0, 0, .55]]);
    if (boxes.length) { gl.useProgram(pLine); gl.uniformMatrix4fv(uL.PV, false, PV); gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); for (const b of boxes) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, cube(b[0], b[1], b[2])); gl.uniform4fv(uL.C, b[3]); gl.drawArrays(gl.LINES, 0, 24); } }
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
    api.pos = [P.x, P.y, P.z]; api.fly = P.fly; api.yaw = P.yaw; api.stats.quads = quads;
    if (tqOpen) { gl.endQuery(tq.TIME_ELAPSED_EXT); tqOpen = false; }
    fire('frame');
  };

  const giveUp = () => { running = false; if (document.pointerLockElement === cv) document.exitPointerLock(); if (api.touch) api.touchPlay(false); api.ok = false; root.classList.add('w6-still'); fire('slow'); };
  api.quality = v => { if (v === 0) giveUp(); else q = v; };
  api.pause = on => { paused = !!on; };   // the page stops the drawing while something covers it (the live map)
  /* the browser took the graphics away (too many 3D pages open, a sleeping laptop): back to the still picture */
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; api.ok = false; if (document.pointerLockElement === cv) document.exitPointerLock(); if (api.touch) api.touchPlay(false); root.classList.remove('w6-on', 'w6-ready'); root.classList.add('no-world'); fire('off'); });

  /* ---------- input ---------- */
  addEventListener('mousemove', e => { if (api.locked) { P.yaw += e.movementX * .0023; P.pitch = clamp(P.pitch - e.movementY * .0023, -1.55, 1.55); } else api.idle = [e.clientX / innerWidth - .5, e.clientY / innerHeight - .5]; }, { passive: true });
  api.lock = () => { if (vox && !api.locked) { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } };
  const settle = on => { if (on) { P.yaw += look[0] * .55; P.pitch = clamp(P.pitch - look[1] * .25, -1.55, 1.55); look = [0, 0]; api.idle = [0, 0]; } else { for (const k in keys) keys[k] = false; lmb = false; } root.classList.toggle('w6-play', on); fire(on ? 'lock' : 'unlock'); };
  document.addEventListener('pointerlockchange', () => { api.locked = document.pointerLockElement === cv; settle(api.locked); });
  api.touchPlay = on => { api.touch = on; api.joy = on ? [0, 0] : null; settle(on); };
  api.look = (dx, dy) => { P.yaw += dx; P.pitch = clamp(P.pitch - dy, -1.55, 1.55); };
  const toggleFly = () => { if (api.nofly) return; P.fly = !P.fly; P.vy = 0; if (P.fly) fire('fly'); };
  /* with Ctrl, Alt or the Windows/Command key held the key belongs to the browser (Ctrl+W closes the tab), not to the game */
  const hits = {};
  addEventListener('keydown', e => { if (!api.locked || e.ctrlKey || e.metaKey || e.altKey) return; if (!e.repeat) hits[e.code] = (hits[e.code] || 0) + 1; keys[e.code] = true; if (e.code === 'Space') { const t = performance.now(); if (!e.repeat) { if (t - lastSpace < 300) toggleFly(); lastSpace = t; } e.preventDefault(); } if (e.code === 'KeyF' && !e.repeat) toggleFly(); if (/^(Arrow|Key[WASD])/.test(e.code)) e.preventDefault(); });
  addEventListener('keyup', e => { keys[e.code] = false; });
  cv.addEventListener('mousedown', e => { if (!api.locked) return; if (e.button === 0) lmb = true; else if (e.button === 2) placeBlock(); });
  addEventListener('mouseup', e => { if (e.button === 0) lmb = false; });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  api.ground = (x, z) => { for (let y = Y0 + H - 1; y > Y0; y--) if (SOLID[blockAt(Math.floor(x), y, Math.floor(z))]) return y; return Y0; };
  api.respawn = o => { const s = o || api.spawn; Object.assign(P, { x: s.x, z: s.z, vx: 0, vy: 0, vz: 0, fly: false, ground: false }); if (s.yaw != null) { P.yaw = s.yaw; P.pitch = s.pitch || 0; } P.y = s.y != null ? s.y : api.ground(s.x, s.z) + 1; while (hitAt(P.x, P.y, P.z)) P.y++; P.peak = P.y; };
  api.randomSpawn = () => { let best = null; for (let i = 0; i < 24; i++) { const a = Math.random() * 6.283, r = 96 * Math.sqrt(Math.random()), x = Math.floor(Math.cos(a) * r) + .5, z = Math.floor(Math.sin(a) * r) + .5, y = api.ground(x, z); if (!best || y < best.y) best = { x, z, y }; if (y < 150) break; } api.respawn({ x: best.x, z: best.z }); return [best.x, P.y, best.z]; };
  api.set = o => { Object.assign(P, o); P.peak = P.y; };
  /* for the mini-games (games.html): read and change single blocks, light TNT anywhere, read the view direction and the keys */
  api.at = (x, y, z) => NAMES[blockAt(x, y, z)] || 'air';
  api.solid = (x, y, z) => !!SOLID[blockAt(x, y, z)];
  api.put = (x, y, z, name) => setBlock(x, y, z, name ? (ID[name] || 0) : 0);
  api.tnt = (x, y, z, fuse, r) => { if (setBlock(x, y, z, ID.tnt)) tnts.push({ x, y, z, t: fuse || 1.9, r }); };
  api.dir = () => dirOf(P.yaw, P.pitch);
  api.defuse = () => { for (const b of tnts) if (blockAt(b.x, b.y, b.z) === ID.tnt) setBlock(b.x, b.y, b.z, 0); tnts.length = 0; };   // lit TNT goes out and is gone
  /* a game that sets api.undo = new Map() gets the world back as it was with api.restore(): every run starts in the same spawn */
  api.restore = () => { const u = api.undo; if (!u) return; api.undo = null; for (const [o, id] of u) { vox[o] = id; mark(o % WX, (o / (WX * WZ)) | 0, ((o / WX) | 0) % WZ); } tnts.length = 0; api.undo = new Map(); };
  /* blocks that are only shown (a game's rings): they are not part of the world, so showing and hiding them rebuilds nothing */
  api.overlay = (id, cells, name, glow) => {
    const old = overlays.get(id); if (old) { free(old); overlays.delete(id); } const t = ID[name]; if (!cells || !t) return;
    const m = blank(); for (const c of cells) for (let d = 0; d < 3; d++) for (const sg of [1, -1]) { const B = [c[0], c[1], c[2]]; if (sg > 0) B[d]++; quad(m, d, sg, B, 1, 1, SIDE[t], d * 2 + (sg > 0 ? 0 : 1) + (glow ? 8 : 0)); }
    const g = upload(m); if (g) overlays.set(id, g);
  };
  api.down = c => !!keys[c];
  api.key = (c, on) => { if (on && !keys[c]) hits[c] = (hits[c] || 0) + 1; keys[c] = on; };
  api.hits = c => hits[c] || 0;   // how often a key was pressed: a quick tap between two pictures still counts, a held key counts once
  api.act = (what, on) => { if (what === 'break') lmb = on; else if (what === 'place' && on) placeBlock(); else if (what === 'fly' && on) toggleFly(); };
  /* x-ray: the world goes dim and every ore shows through it */
  let xray = false, oreMesh = null;
  api.xray = on => {
    xray = on == null ? !xray : on;
    if (xray && !oreMesh) {
      const m = blank(), ore = new Uint8Array(256); for (const k in XR) ore[k] = 1;
      for (let y = 0; y < H; y++) for (let z = 0; z < WZ; z++) { const b = (y * WZ + z) * WX; for (let x = 0; x < WX; x++) { const id = vox[b + x]; if (!ore[id]) continue; for (let d = 0; d < 3; d++) for (const s of [1, -1]) { const q = [x, y, z]; q[d] += s; if (keyOf(q[0], q[1], q[2]) >= 0 && ore[vox[(q[1] * WZ + q[2]) * WX + q[0]]]) continue; const B = [x - RX, y + Y0, z - RZ]; if (s > 0) B[d]++; quad(m, d, s, B, 1, 1, XR[id], d * 2 + (s > 0 ? 0 : 1) + 8); } } }
      oreMesh = upload(m);
    }
    fire('xray', { on: xray }); return xray;
  };
  api.icon = name => { const id = ID[name]; if (!id) return ''; const c = document.createElement('canvas'); c.width = c.height = 16; c.getContext('2d').putImageData(new ImageData(layers[SIDE[id]], 16, 16), 0, 0); return c.toDataURL(); };
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(cv);

  /* ---------- start: the nearest pieces of the world appear first ---------- */
  (async () => {
    const t0 = performance.now();
    const [names, near, farb] = await Promise.all([fetch(WDIR + 'names.json').then(r => r.json()), gunzip(WDIR + 'near.bin.gz'), gunzip(WDIR + 'far.bin.gz')]);
    buildBlocks(names); vox = near; for (let i = 0; i < vox.length; i++) if (vox[i] && vox[i] !== SEAL && !KIND[vox[i]]) vox[i] = 0;
    fh = new Uint16Array(farb.buffer, 0, FNX * FNZ); ft = farb.subarray(FNX * FNZ * 2);
    const data = new Uint8Array(layers.length * 1024); layers.forEach((l, i) => data.set(l, i * 1024));
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 16, 16, layers.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    occInit(); api.respawn(); api.stats.loadMs = Math.round(performance.now() - t0);
    const f = meshFar(); far = [upload(f[0]), upload(f[1])]; quads += (f[0].i.length + f[1].i.length) / 6;
    const order = []; for (let k = 0; k < chunks.length; k++) { const cx = k % NCX, cz = ((k / NCX) | 0) % NCZ, cy = (k / (NCX * NCZ)) | 0; order.push([Math.hypot(cx * CH + 16 - RX - P.x, cy * CY + 17 + Y0 - P.y, cz * CH + 16 - RZ - P.z), k]); } order.sort((a, b) => a[0] - b[0]);
    running = true; last = performance.now(); requestAnimationFrame(draw);
    const t1 = performance.now(); let k = 0, shown = false;
    const more = () => {
      const t = performance.now(); while (k < order.length && performance.now() - t < 12) { buildChunk(order[k][1]); k++; }
      if (!shown && k >= 14) { shown = true; root.classList.add('w6-on'); fire('show'); }
      if (k < order.length) { setTimeout(more, 0); return; }
      api.ready = true; api.stats.meshMs = Math.round(performance.now() - t1); root.classList.add('w6-ready'); fire('ready');
    };
    more();
  })().catch(e => { console.error('world', e); running = false; api.ok = false; root.classList.add('no-world'); fire('off'); });
  };
  try { start(); } catch (e) { console.error('world', e); if (window.W6) window.W6.ok = false; document.documentElement.classList.add('no-world'); }
})();
