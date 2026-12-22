// Every surface in the station is generated here: albedo + normal + roughness/metalness.
import * as THREE from 'three';
import { clamp, lerp, smooth, fbm, vnoise, hash2 } from './util.js';

const S = 512;
function make(fn, { nscale = 2.2, size = S } = {}) {
  const n = size, H = new Float32Array(n * n), C = new Uint8ClampedArray(n * n * 4), R = new Uint8ClampedArray(n * n * 4), N = new Uint8ClampedArray(n * n * 4);
  const o = { h: 0, r: 0, g: 0, b: 0, rough: .6, metal: 0 };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    o.rough = .6; o.metal = 0; o.h = .5; fn(x / n, y / n, o, x, y);
    const i = y * n + x, j = i * 4; H[i] = o.h;
    C[j] = o.r * 255; C[j + 1] = o.g * 255; C[j + 2] = o.b * 255; C[j + 3] = 255;
    R[j] = 255; R[j + 1] = clamp(o.rough) * 255; R[j + 2] = clamp(o.metal) * 255; R[j + 3] = 255;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const l = H[y * n + (x + n - 1) % n], r = H[y * n + (x + 1) % n], u = H[((y + n - 1) % n) * n + x], d = H[((y + 1) % n) * n + x];
    let nx = (l - r) * nscale * 4, ny = (d - u) * nscale * 4; const il = 1 / Math.hypot(nx, ny, 1), j = (y * n + x) * 4;
    N[j] = (nx * il * .5 + .5) * 255; N[j + 1] = (ny * il * .5 + .5) * 255; N[j + 2] = (il * .5 + .5) * 255; N[j + 3] = 255;
  }
  const tex = (d, srgb) => {
    const c = document.createElement('canvas'); c.width = c.height = n;
    c.getContext('2d').putImageData(new ImageData(d, n, n), 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  return { map: tex(C, true), normalMap: tex(N), roughnessMap: tex(R) };
}
const mix3 = (o, r, g, b, t) => { o.r = lerp(o.r, r, t); o.g = lerp(o.g, g, t); o.b = lerp(o.b, b, t); };
const line = (d, w) => 1 - smooth(w * .5, w, Math.abs(d));
const edge = (u, k) => { const f = u * k - Math.floor(u * k); return Math.min(f, 1 - f) / k; };

// rust + grime shared by painted metals. v grows downward on walls (flipY makes v=0 the top row of the canvas)
function weather(o, u, v, amt) {
  const big = fbm(u, v, 4, 5, 1), fine = fbm(u, v, 24, 3, 2), streak = fbm(u, v * .12, 32, 3, 3);
  const rust = smooth(.66 - amt * .15, .75 - amt * .13, big * .72 + fine * .28);
  const run = smooth(.55, .85, streak) * smooth(.4, .7, big) * amt;
  mix3(o, .30 + fine * .16, .15 + fine * .07, .075, rust * .92); mix3(o, .20, .12, .07, run * .7);
  o.rough = lerp(o.rough, .92, rust); o.metal *= 1 - rust; o.h += rust * (fine - .35) * .25;
  const grime = smooth(.35, .8, fbm(u, v, 6, 4, 5)); mix3(o, .045, .05, .045, grime * .55 * amt); o.rough += grime * .12;
  return rust;
}
function panelTex(top, low, { amt = .8, stripe = null, seamK = 1 } = {}) {
  return make((u, v, o) => {
    const c = v > .56 ? low : top; const m = .93 + fbm(u, v, 16, 3) * .14;
    o.r = c[0] * m; o.g = c[1] * m; o.b = c[2] * m; o.rough = .48 + fbm(u, v, 10, 3, 9) * .2; o.metal = .15; o.h = .5;
    if (stripe && Math.abs(v - .56) < .014) mix3(o, ...stripe, .95);
    const sx = edge(u, 2 * seamK), sy = Math.min(edge(v, 1), Math.abs(v - .56)); const d = Math.min(sx, sy);
    o.h -= line(d, .008) * .5; mix3(o, .02, .02, .02, line(d, .010) * .85);
    // rivets
    const rv = (a, k) => { const f = a * k; return (f - Math.floor(f) - .5) / k; };
    const rx = Math.min(Math.abs(sx - .028)), ry = rv(v, 14), rr = Math.hypot(rx, ry); if (rr < .0075) { o.h += .35 * (1 - rr / .0075); mix3(o, .1, .1, .1, .25); }
    weather(o, u, v, amt);
    if (v > .9) mix3(o, .03, .035, .03, (v - .9) * 6);
  });
}
export function buildTextures(progress) {
  const T = {};
  T.panel = panelTex([.42, .47, .43], [.17, .25, .24], { stripe: [.55, .33, .12] });
  T.lab = make((u, v, o) => {
    const e = Math.min(edge(u, 8), edge(v, 8)), id = hash2(Math.floor(u * 8), Math.floor(v * 8) + 40);
    const m = .9 + id * .1; o.r = .60 * m; o.g = .64 * m; o.b = .59 * m; o.rough = .22 + fbm(u, v, 12, 3) * .3; o.metal = 0; o.h = .6 + smooth(0, .009, e) * .25;
    if (id > .93) { const ck = Math.abs(fbm(u, v, 20, 2, 8) - .5); if (ck < .02) { o.h -= .2; mix3(o, .1, .1, .1, .8); } }
    mix3(o, .13, .12, .09, 1 - smooth(.002, .007, e));
    const g = smooth(.42, .78, fbm(u, v, 5, 5, 4)); mix3(o, .19, .17, .10, g * .75); o.rough += g * .4;
    const s = smooth(.56, .82, fbm(u, v * .1, 28, 3, 6)); mix3(o, .14, .10, .05, s * .6);
  });
  T.rust = panelTex([.24, .26, .23], [.20, .20, .17], { amt: 1.45 });
  T.tile = make((u, v, o) => {
    const k = 8, e = Math.min(edge(u, k), edge(v, k)), a = Math.floor(u * k), b = Math.floor(v * k), id = hash2(a, b + 9), ck = (a + b) & 1;
    const m = .85 + id * .15; if (ck) { o.r = .36 * m; o.g = .37 * m; o.b = .31 * m; } else { o.r = .12 * m; o.g = .17 * m; o.b = .16 * m; }
    o.rough = .28 + fbm(u, v, 14, 3) * .35; o.h = .5 + smooth(0, .006, e) * .12; mix3(o, .03, .03, .025, 1 - smooth(.001, .005, e));
    const g = smooth(.4, .75, fbm(u, v, 5, 5, 11)); mix3(o, .07, .065, .045, g * .8); o.rough += g * .35;
  });
  T.plate = make((u, v, o) => {
    const k = 16, fu = u * k, fv = v * k, a = Math.floor(fu), b = Math.floor(fv), x = fu - a - .5, y = fv - b - .5, s = (a + b) & 1 ? 1 : -1;
    const dx = (x + s * y) * .707, dy = (x - s * y) * .707, d = Math.hypot(dx * 2.6, dy * .95); const t = 1 - smooth(.3, .42, d);
    const w = fbm(u, v, 12, 4); o.r = o.g = o.b = .17 + w * .1 + t * .08; o.b *= 1.02; o.rough = .42 + w * .3 - t * .12; o.metal = .75; o.h = .4 + t * .35;
    weather(o, u, v, .75);
  });
  T.grate = make((u, v, o) => {
    const k = 16, x = Math.abs((u * k) % 1 - .5), y = Math.abs((v * k * .5) % 1 - .5); const bar = Math.max(smooth(.33, .39, x), smooth(.42, .455, y));
    const w = fbm(u, v, 16, 3); o.r = lerp(.008, .24 + w * .1, bar); o.g = lerp(.01, .24 + w * .09, bar); o.b = lerp(.01, .23 + w * .08, bar);
    o.rough = lerp(1, .5 + w * .2, bar); o.metal = bar * .7; o.h = bar * .8; if (bar > .3) weather(o, u, v, .7);
  });
  T.ceil = make((u, v, o) => {
    const e = Math.min(edge(u, 2), edge(v, 2)), w = fbm(u, v, 10, 4); o.r = .19 + w * .08; o.g = .21 + w * .08; o.b = .2 + w * .07; o.rough = .75; o.h = .5 - line(e, .01) * .4;
    mix3(o, .02, .02, .02, line(e, .012) * .8); weather(o, u, v, .9);
  });
  T.metal = make((u, v, o) => {
    const w = fbm(u, v * .2, 40, 3), b = fbm(u, v, 6, 4, 3); o.r = o.g = o.b = .46 + w * .16 + b * .1; o.rough = .38 + b * .35; o.metal = .85; o.h = .5 + w * .04;
    const sc = Math.abs(vnoise(u * 60 + v * 20, v * 8, 60) - .5); if (sc < .02) o.rough -= .12;
    mix3(o, .24, .13, .07, smooth(.6, .78, b) * .8); if (b > .66) { o.metal = .2; o.rough = .9; }
  });
  T.paint = make((u, v, o) => { // neutral painted steel, tinted by material colour
    const w = fbm(u, v, 8, 5), f = fbm(u, v, 40, 2, 4); o.r = o.g = o.b = .66 + w * .2; o.rough = .42 + w * .25; o.metal = .1; o.h = .5 + f * .02;
    const chip = smooth(.64, .67, w * .7 + f * .3); mix3(o, .19, .13, .09, chip); o.h -= chip * .2; o.rough = lerp(o.rough, .85, chip);
    mix3(o, .15, .14, .11, smooth(.45, .8, fbm(u, v, 5, 4, 7)) * .5);
  });
  T.cloth = make((u, v, o) => {
    const a = Math.sin(u * Math.PI * 2 * 96) * Math.sin(v * Math.PI * 2 * 96), w = fbm(u, v, 6, 4); o.r = o.g = o.b = .55 + a * .06 + w * .22; o.rough = .95; o.h = .5 + a * .08 + w * .5;
    const st = smooth(.56, .7, fbm(u, v, 4, 5, 2)); mix3(o, .2, .15, .1, st * .55);
  }, { nscale: 1.6 });
  T.flesh = make((u, v, o) => {
    const w = fbm(u, v, 6, 5), f = fbm(u, v, 30, 3, 5), vein = 1 - smooth(0, .03, Math.abs(fbm(u, v, 5, 4, 8) - .5));
    o.r = .52 + w * .2; o.g = .47 + w * .2; o.b = .42 + w * .16; mix3(o, .23, .10, .13, vein * .5); mix3(o, .2, .2, .2, smooth(.55, .8, w) * .45);
    o.rough = .22 + f * .3; o.h = .5 + f * .35 + vein * .12 + w * .3;
  }, { nscale: 1.4 });
  return T;
}
export function buildMaterials(T) {
  const std = (t, p = {}) => { const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, metalnessMap: t.roughnessMap, metalness: 1, roughness: 1, vertexColors: true, ...p }); return m; };
  const M = {
    panel: std(T.panel), lab: std(T.lab), rust: std(T.rust), tile: std(T.tile), plate: std(T.plate), grate: std(T.grate), ceil: std(T.ceil), metal: std(T.metal),
    cloth: std(T.cloth, { side: THREE.DoubleSide }), flesh: std(T.flesh),
  };
  const tint = (k, c, t = T.paint, p) => { M[k] = std(t, { color: c, ...p }); };
  tint('white', 0xb9c0b4); tint('green', 0x4a6a5c); tint('red', 0xa02a1c); tint('yellow', 0xc79323); tint('dark', 0x2a2f30); tint('blue', 0x2f4c66); tint('cream', 0xb0a583);
  tint('orange', 0xb8541c); tint('wood', 0x7a5232, T.cloth); tint('suit', 0x9a5a22, T.cloth); tint('sheet', 0xa8a890, T.cloth); tint('blanket', 0x44594e, T.cloth); tint('rubber', 0x17191a, T.cloth);
  tint('black', 0x08090a, T.paint); tint('chrome', 0xd8dcdc, T.metal, {}); tint('brass', 0xb08840, T.metal);
  M.glass = new THREE.MeshStandardMaterial({ color: 0x223230, roughness: .06, metalness: .2, transparent: true, opacity: .28, side: THREE.DoubleSide, depthWrite: false });
  M.blood = new THREE.MeshStandardMaterial({ color: 0x2a0504, roughness: .25, metalness: 0 });
  return M;
}
// Text and decals drawn onto canvas
export function textTexture(draw, w = 512, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
