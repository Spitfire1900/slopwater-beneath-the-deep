// Grid-based deck builder: carving, geometry batching with baked corner shading, doors, collision, line of sight and A*.
import * as THREE from 'three';
import { clamp, lerp, damp, rng, rand } from './util.js';
import { textTexture } from './textures.js';

const V3 = THREE.Vector3, _p = new V3(), _n = new V3(), _nm = new THREE.Matrix3();
const CH = 10; // batching chunk, metres
export const FONT = { ui: '"Barlow Condensed", sans-serif', type: '"Courier Prime", monospace', hand: '"Reenie Beanie", cursive' };

export class World {
  constructor(M, W, H, opt = {}) {
    Object.assign(this, { M, W, H, opt }); this.group = new THREE.Group(); this.floor = new Uint8Array(W * H); this.room = new Int16Array(W * H).fill(-1); this.fy = new Float32Array(W * H); this.cy = new Float32Array(W * H).fill(2.8); this.block = new Uint8Array(W * H);
    this.rooms = []; this.doors = []; this.cols = []; this.lights = []; this.items = []; this.lockers = []; this.updaters = []; this.buckets = new Map(); this.triggers = []; this.debris = []; this.speakers = []; this.throwables = []; this.water = opt.water ?? null;
    this.m = new THREE.Matrix4(); this.r = rng(opt.seed || 5); this.doorAt = new Map();
  }
  i(x, z) { return z * this.W + x; } in(x, z) { return x >= 0 && z >= 0 && x < this.W && z < this.H; }
  isFloor(x, z) { return this.in(x, z) && this.floor[this.i(x, z)] === 1; }
  carve(id, x, z, w, h, o = {}) {
    const R = { id, x, z, w, h, cx: x + w / 2, cz: z + h / 2, ceil: 2.8, mat: 'panel', flo: 'plate', name: '', ...o }; const n = this.rooms.push(R) - 1; R.index = n; this.rooms[id] = R;
    for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) { const k = this.i(i, j); if (this.floor[k] && !o.over) continue; this.floor[k] = 1; this.room[k] = n; this.fy[k] = R.y || 0; this.cy[k] = (R.y || 0) + R.ceil; } return R;
  }
  door(id, x, z, axis, o = {}) { // axis: direction of travel through the door
    this.carve('d_' + id, x, z, 1, 1, { ceil: 2.15, mat: 'metal', flo: 'plate', isDoor: true, y: o.y || 0 }); const D = { id, x, z, axis, open: 0, want: 0, locked: false, cx: x + .5, cz: z + .5, speed: 1.9, y: o.y || 0, ...o }; if (o.start) D.open = D.want = 1; this.doors.push(D); this.doors[id] = D; this.doorAt.set(this.i(x, z), D); return D;
  }
  surface(x, z) { if (this.water !== null && this.floorY(x, z) < this.water - .1) return 'water'; const f = this.roomAt(x, z)?.flo; return f === 'tile' || f === 'grate' ? f : 'plate'; }
  // how rusty the floor is right here, read from the same texture you can see
  rust(x, z) { const f = this.roomAt(x, z)?.flo; if (f !== 'plate' && f !== 'grate') return 0; const C = this.M._floorpx ||= {}; const px = C[f] ||= (() => { const c = this.M[f].map.image; return { n: c.width, d: c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data }; })(); let s = 0; for (const [a, b] of [[0, 0], [.05, .03], [-.05, .04], [.02, -.07], [-.03, -.05]]) { const u = (x + a) * .5, v = (z + b) * .5, X = Math.floor((u - Math.floor(u)) * px.n), Y = Math.floor((1 - (v - Math.floor(v))) * px.n) % px.n, i = (Y * px.n + X) * 4; s += clamp(((px.d[i] - px.d[i + 2]) / 255 - .07) / .16); } return s / 5; }
  litter(x, z) { for (const q of this.debris) if ((q.x - x) ** 2 + (q.z - z) ** 2 < q.r * q.r) return q.k; return null; }
  roomAt(x, z) { const a = Math.floor(x), b = Math.floor(z); return this.in(a, b) ? this.rooms[this.room[this.i(a, b)]] : null; }
  floorY(x, z) { const a = Math.floor(x), b = Math.floor(z); return this.in(a, b) ? this.fy[this.i(a, b)] : 0; }
  // ---- transform-local geometry ----
  at(x, z, ry = 0, y = null) { this.m.makeRotationY(ry).setPosition(x, y ?? this.floorY(x, z), z); this.ry = ry; return this; }
  bucket(mat, x, z) { const k = mat + '|' + Math.floor(x / CH) + '|' + Math.floor(z / CH); let b = this.buckets.get(k); if (!b) this.buckets.set(k, b = { mat, p: [], n: [], u: [], c: [], i: [] }); return b; }
  quad(b, P, N, U, C) { const o = b.p.length / 3; for (let k = 0; k < 4; k++) { b.p.push(P[k][0], P[k][1], P[k][2]); b.n.push(N[0], N[1], N[2]); b.u.push(U[k][0], U[k][1]); const c = C[k]; typeof c === 'number' ? b.c.push(c, c, c) : b.c.push(...c); } b.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  geo(mat, g, local, color = [1, 1, 1]) { // merge arbitrary geometry at current transform
    const m = local ? new THREE.Matrix4().multiplyMatrices(this.m, local) : this.m, e = m.elements, b = this.bucket(mat, e[12], e[14]), o = b.p.length / 3, P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color; _nm.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) { _p.fromBufferAttribute(P, i).applyMatrix4(m); _n.fromBufferAttribute(Nn, i).applyMatrix3(_nm).normalize(); b.p.push(_p.x, _p.y, _p.z); b.n.push(_n.x, _n.y, _n.z); b.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); C ? b.c.push(C.getX(i) * color[0], C.getY(i) * color[1], C.getZ(i) * color[2]) : b.c.push(...color); }
    if (g.index) for (let i = 0; i < g.index.count; i++) b.i.push(o + g.index.getX(i)); else for (let i = 0; i < P.count; i++) b.i.push(o + i);
  }
  box(mat, x, y, z, sx, sy, sz, o = {}) { // centred x,z; y = base
    const g = new THREE.BoxGeometry(sx, sy, sz), U = g.attributes.uv, N = g.attributes.normal, P = g.attributes.position, s = o.uv ?? .5, ox = this.r() * 3, oy = this.r() * 3;
    for (let i = 0; i < U.count; i++) { const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)); const a = nx > .5 ? P.getZ(i) : P.getX(i), b = ny > .5 ? P.getZ(i) : P.getY(i); U.setXY(i, a * s + ox, b * s + oy); }
    const l = new THREE.Matrix4(); if (o.rx || o.ry || o.rz) l.makeRotationFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)); l.setPosition(x, y + sy / 2, z); this.geo(mat, g, l, o.color); return this;
  }
  cyl(mat, x, y, z, r, h, o = {}) { // axis y by default; o.ax 'x'|'z'; y = base for vertical, centre for others
    const g = new THREE.CylinderGeometry(o.rt ?? r, r, h, o.seg || 12, 1, o.openEnded || false), U = g.attributes.uv, Nr = g.attributes.normal; for (let i = 0; i < U.count; i++) Math.abs(Nr.getY(i)) > .9 ? U.setXY(i, .3 + U.getX(i) * r, .2 + U.getY(i) * r) : U.setXY(i, U.getX(i) * Math.max(1, Math.round(r * 6)) * .5, U.getY(i) * h * .5);
    const l = new THREE.Matrix4(); if (o.ax === 'x') l.makeRotationZ(Math.PI / 2); if (o.ax === 'z') l.makeRotationX(Math.PI / 2); if (o.rot) l.makeRotationFromEuler(new THREE.Euler(...o.rot)); l.setPosition(x, o.ax || o.rot ? y : y + h / 2, z); this.geo(mat, g, l, o.color); return this;
  }
  ball(mat, x, y, z, r, o = {}) { const g = new THREE.SphereGeometry(r, o.seg || 12, o.seg2 || 8), l = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion(), new V3(o.sx || 1, o.sy || 1, o.sz || 1)); this.geo(mat, g, l, o.color); return this; }
  tor(mat, x, y, z, R, r, o = {}) { const g = new THREE.TorusGeometry(R, r, o.seg2 || 8, o.seg || 24), l = new THREE.Matrix4(); if (o.rot) l.makeRotationFromEuler(new THREE.Euler(...o.rot)); l.setPosition(x, y, z); this.geo(mat, g, l, o.color); return this; }
  // standalone mesh placed at the current transform
  mesh(g, mat, x = 0, y = 0, z = 0) { const h = new THREE.Group(); h.applyMatrix4(this.m); const m = new THREE.Mesh(g, typeof mat === 'string' ? this.M[mat] : mat); if (!g.attributes.color && m.material.vertexColors) { const c = new Float32Array(g.attributes.position.count * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); } m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; h.add(m); this.group.add(h); m.holder = h; return m; }
  wp(x, y, z) { return new V3(x, y, z).applyMatrix4(this.m); }
  col(x0, z0, x1, z1, h = 1, o = {}) { const a = this.wp(x0, 0, z0), b = this.wp(x1, 0, z1); const c = { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z), y0: a.y, y1: a.y + h, ...o }; this.cols.push(c); return c; }
  decal(draw, x, y, z, w, h, o = {}) { const px = o.px || 256, t = textTexture(draw, Math.round(px * Math.max(1, w / h)), Math.round(px * Math.max(1, h / w))); const mat = o.glow ? new THREE.MeshBasicMaterial({ map: t, transparent: !!o.alpha, toneMapped: false, color: new THREE.Color(o.glow, o.glow, o.glow) }) : new THREE.MeshStandardMaterial({ map: t, transparent: o.alpha !== false, roughness: o.rough ?? .7, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 }); const m = this.mesh(new THREE.PlaneGeometry(w, h), mat, x, y, z); m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0); m.castShadow = false; return m; }
  item(o) { const it = { r: 1.9, hold: 0, enabled: true, done: false, ...o }; if (!(it.pos instanceof V3)) it.pos = this.wp(...it.pos); this.items.push(it); if (it.id) this.items[it.id] = it; return it; }
  light(x, y, z, o = {}) { const p = this.wp(x, y, z), L = { x: p.x, y: p.y, z: p.z, color: new THREE.Color(o.color ?? 0xcfe3d2), int: o.int ?? 9, range: o.range ?? 8, state: o.state ?? 'on', k: 0, seed: this.r() * 100, group: o.group || 'main', bulb: null, ...(o.id ? { id: o.id } : {}) }; if (o.bulb) { L.bulb = o.bulb; L.bulbMat = o.bulb.material; } this.lights.push(L); if (o.id) this.lights[o.id] = L; return L; }
  // ---- build static shell ----
  finish() {
    const { W, H, M } = this; const solid = (x, z) => !this.isFloor(x, z);
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const k = this.i(x, z); if (!this.floor[k]) continue; const R = this.rooms[this.room[k]], y0 = this.fy[k], y1 = this.cy[k]; const s = .5;
      const ao = (cx, cz, a, b) => { let n = 0; for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const X = cx + dx, Z = cz + dz; if (solid(X, Z)) n++; else if (b && this.cy[this.i(X, Z)] < y1 - .1) n++; else if (!b && this.fy[this.i(X, Z)] > y0 + .1) n++; } return n ? (n > 2 ? .34 : .46) : 1; };
      if (!R.pit) { const c = [ao(x, z), ao(x, z + 1), ao(x + 1, z + 1), ao(x + 1, z)]; const b = this.bucket(R.flo, x, z); const m = R.flo === 'tile' ? .5 : .5; this.quad(b, [[x, y0, z], [x, y0, z + 1], [x + 1, y0, z + 1], [x + 1, y0, z]], [0, 1, 0], [[x * m, z * m], [x * m, (z + 1) * m], [(x + 1) * m, (z + 1) * m], [(x + 1) * m, z * m]], c); }
      if (!R.noCeil) { const c = [ao(x, z, 0, 1), ao(x + 1, z, 0, 1), ao(x + 1, z + 1, 0, 1), ao(x, z + 1, 0, 1)]; this.quad(this.bucket('ceil', x, z), [[x, y1, z], [x + 1, y1, z], [x + 1, y1, z + 1], [x, y1, z + 1]], [0, -1, 0], [[x * s, z * s], [(x + 1) * s, z * s], [(x + 1) * s, (z + 1) * s], [x * s, (z + 1) * s]], c); }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz; const segs = []; let lo = R.pit ? y0 - 14 : y0;
        if (solid(nx, nz)) segs.push([lo, y1, R.mat]); else { const j = this.i(nx, nz), nr = this.rooms[this.room[j]]; if (this.cy[j] < y1 - .01) segs.push([this.cy[j], y1, R.mat]); if (nr.pit ? false : this.fy[j] > y0 + .01 || R.pit) segs.push([lo, this.fy[j], 'plate']); }
        if (!segs.length) continue; const px = dx > 0 ? x + 1 : dx < 0 ? x : null, pz = dz > 0 ? z + 1 : dz < 0 ? z : null; // endpoints ordered so the face looks inward
        const A = px !== null ? [px, dx > 0 ? z : z + 1] : [dz > 0 ? x + 1 : x, pz], B = px !== null ? [px, dx > 0 ? z + 1 : z] : [dz > 0 ? x : x + 1, pz]; const N = [-dx, 0, -dz];
        const end = (q) => { const ex = Math.floor(q[0] + (px !== null ? (dx > 0 ? -.5 : .5) : (q[0] > x ? .5 : -.5))), ez = Math.floor(q[1] + (px !== null ? (q[1] > z ? .5 : -.5) : (dz > 0 ? -.5 : .5))); return solid(ex, ez) ? .5 : 1; };
        const ea = end(A), eb = end(B);
        for (const [a, b, mat] of segs) { const ys = b - a > 1.2 ? [a, a + .32, b - .38, b] : [a, b], cs = b - a > 1.2 ? [.42, .95, .95, .46] : [.6, .8]; const T = q => (px !== null ? q[1] : q[0]) / 2.8, bk = this.bucket(mat, x, z);
          for (let q = 0; q < ys.length - 1; q++) { const l = ys[q], h = ys[q + 1]; this.quad(bk, [[A[0], l, A[1]], [B[0], l, B[1]], [B[0], h, B[1]], [A[0], h, A[1]]], N, [[T(A), (l - y0) / 2.8], [T(B), (l - y0) / 2.8], [T(B), (h - y0) / 2.8], [T(A), (h - y0) / 2.8]], [cs[q] * ea, cs[q] * eb, cs[q + 1] * eb, cs[q + 1] * ea]); } }
      }
    }
    for (const D of this.doors) this.buildDoor(D);
    this.statics = [];
    for (const b of this.buckets.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); const m = new THREE.Mesh(g, M[b.mat]); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); this.statics.push(m); }
    this.buckets.clear(); this.navBlock(); if (this.water !== null) this.buildWater(); return this;
  }
  navBlock() { this.block.fill(0); for (let z = 0; z < this.H; z++) for (let x = 0; x < this.W; x++) { const k = this.i(x, z); if (!this.floor[k]) continue; if (this.rooms[this.room[k]].pit) { this.block[k] = 1; continue; } for (const c of this.cols) if (!c.off && c.y1 - c.y0 > .3 && x + .5 > c.x0 - .24 && x + .5 < c.x1 + .24 && z + .5 > c.z0 - .24 && z + .5 < c.z1 + .24) { this.block[k] = 1; break; } } }
  buildDoor(D) {
    const M = this.M, g = new THREE.Group(); g.position.set(D.cx, D.y, D.cz); g.rotation.y = D.axis === 'x' ? Math.PI / 2 : 0; this.group.add(g); // local z = travel
    const add = (mat, x, y, z, sx, sy, sz, p = g) => { const G = new THREE.BoxGeometry(sx, sy, sz), c = new Float32Array(G.attributes.position.count * 3).fill(1); G.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = new THREE.Mesh(G, M[mat] || mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
    const col = D.color || 'green'; for (const s of [1, -1]) { add('yellow', .53 * s, 1.08, .52, .1, 2.2, .06); add('yellow', .53 * s, 1.08, -.52, .1, 2.2, .06); } for (const s of [1, -1]) add('yellow', 0, 2.2, .52 * s, 1.16, .12, .06);
    const L = new THREE.Group(); g.add(L); D.leaf = L; add(col, 0, 1.07, 0, 1.0, 2.13, .09, L); for (const y of [.35, 1.0, 1.95]) for (const s of [1, -1]) add('dark', 0, y, .055 * s, .92, .07, .03, L); for (const s of [1, -1]) { add('chrome', .34, 1.13, .07 * s, .05, .3, .05, L); add(new THREE.MeshStandardMaterial({ color: 0x050a0a, roughness: .08 }), 0, 1.58, .05 * s, .3, .3, .012, L); add('dark', 0, 1.58, .046 * s, .38, .38, .012, L); }
    D.lamp = []; for (const s of [1, -1]) { const m = add(new THREE.MeshBasicMaterial({ color: 0x000000 }), .4, 2.2, .56 * s, .10, .05, .03); m.castShadow = false; D.lamp.push(m); }
    if (D.sign) D.sign.forEach((t, i) => { if (!t) return; const s = i ? -1 : 1, tx = textTexture((c, w, h) => { c.fillStyle = '#10201c'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8fae9b'; c.lineWidth = 6; c.strokeRect(8, 8, w - 16, h - 16); c.fillStyle = '#d6e6d0'; c.font = `600 ${t.length > 14 ? 70 : 84}px ${FONT.ui}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t.toUpperCase(), w / 2, h / 2 + 4); }, 640, 128); const m = new THREE.Mesh(new THREE.PlaneGeometry(.9, .18), new THREE.MeshBasicMaterial({ map: tx, color: new THREE.Color(.30, .32, .30) })); m.position.set(0, 2.40, .515 * s); if (i) m.rotation.y = Math.PI; g.add(m); });
    D.group = g; this.updateDoor(D, 0);
    if (!D.scripted) this.item({ id: 'door_' + D.id, pos: new V3(D.cx, D.y + 1.15, D.cz), r: 2.1, door: D, label: () => D.locked ? (D.lockText || 'Locked') : D.want ? 'Close' : 'Open', quiet: () => D.locked, fn: G => G.useDoor(D) });
  }
  updateDoor(D, dt) { if (D.jam) D.want = Math.min(D.want, D.jam); const a = D.open; if (D.open < D.want) D.open = Math.min(D.want, D.open + dt * D.speed); else if (D.open > D.want) D.open = Math.max(D.want, D.open - dt * D.speed * (D.slam ? 4 : 1.2)); D.leaf.position.x = -.97 * D.open; const c = D.dead ? 0x000000 : D.locked ? 0xff2211 : 0x22cc77; for (const m of D.lamp) m.material.color.setHex(c).multiplyScalar(D.dead ? 0 : 1.6); return a !== D.open; }
  buildWater() {
    const n = 256, d = new Uint8Array(n * n * 4); const w = []; const r = rng(3); for (let i = 0; i < 22; i++) w.push([Math.round(r.range(-9, 9)), Math.round(r.range(-9, 9)), r() * 6.28, r.range(.3, 1)]); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = 0, b = 0; for (const [p, q, f, k] of w) { const c = Math.cos((p * x + q * y) / n * 6.283 + f) * k; a += c * p; b += c * q; } const s = .035, l = 1 / Math.hypot(a * s, b * s, 1), i = (y * n + x) * 4; d[i] = (a * s * l * .5 + .5) * 255; d[i + 1] = (b * s * l * .5 + .5) * 255; d[i + 2] = (l * .5 + .5) * 255; d[i + 3] = 255; }
    const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.repeat.set(this.W / 3.2, this.H / 3.2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x1a2c25, roughness: .12, metalness: .1, normalMap: t, transparent: true, opacity: .88, normalScale: new THREE.Vector2(.8, .8) });
    mat.onBeforeCompile = s => { s.uniforms.uT = this.wt = { value: 0 }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <normal_fragment_maps>', `vec3 mapN = texture2D( normalMap, vNormalMapUv + vec2(uT*.011, uT*.007) ).xyz * 2.0 - 1.0; mapN += texture2D( normalMap, vNormalMapUv*1.7 - vec2(uT*.009, -uT*.013) ).xyz * 2.0 - 1.0; mapN = normalize(mapN); mapN.xy *= normalScale; normal = normalize( tbn * mapN );`); };
    const g = new THREE.PlaneGeometry(this.opt.waterW || this.W, this.H, 1, 1); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.set((this.opt.waterW || this.W) / 2, this.water, this.H / 2); m.receiveShadow = true; m.renderOrder = 2; this.group.add(m); this.waterMesh = m;
    this.rings = []; const rg = new THREE.RingGeometry(.82, 1, 40); rg.rotateX(-Math.PI / 2); for (let i = 0; i < 26; i++) { const q = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x5b7a6c, roughness: .1, transparent: true, opacity: 0, depthWrite: false })); q.renderOrder = 3; q.visible = false; q.life = 0; this.group.add(q); this.rings.push(q); }
  }
  ripple(x, z, s = 1) { if (this.water === null || this.floorY(x, z) >= this.water) return; const q = this.rings.find(r => r.life <= 0); if (!q) return; q.position.set(x, this.water + .012, z); q.life = 1; q.s = s; q.visible = true; }
  update(dt, t) {
    let ch = false; for (const D of this.doors) if (D.open !== D.want || D.locked !== D._l || D.dead !== D._d) { D._l = D.locked; D._d = D.dead; ch = this.updateDoor(D, dt) || ch; } if (this.wt) this.wt.value = t; if (this.rings) for (const q of this.rings) if (q.life > 0) { q.life -= dt * .7; const k = 1 - q.life; q.scale.setScalar(.15 + k * 1.7 * q.s); q.material.opacity = q.life * .22; if (q.life <= 0) q.visible = false; }
    for (const u of this.updaters) u(dt, t); return ch;
  }
  // ---- queries ----
  solidAt(x, z) { const a = Math.floor(x), b = Math.floor(z); if (!this.isFloor(a, b)) return true; const D = this.doorAt.get(this.i(a, b)); return D && D.open < .45 ? true : false; }
  collide(p, r, y0 = 0, y1 = 1.7) { // push a circle out of walls, doors and props
    for (let it = 0; it < 3; it++) {
      let hit = false; const X = Math.floor(p.x), Z = Math.floor(p.z); const push = (x0, z0, x1, z1) => { const cx = clamp(p.x, x0, x1), cz = clamp(p.z, z0, z1); let dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (d >= r) return; hit = true; if (d < 1e-5) { const l = p.x - x0, R = x1 - p.x, t = p.z - z0, b = z1 - p.z, m = Math.min(l, R, t, b); if (m === l) p.x = x0 - r; else if (m === R) p.x = x1 + r; else if (m === t) p.z = z0 - r; else p.z = z1 + r; } else { p.x = cx + dx / d * r; p.z = cz + dz / d * r; } };
      for (let z = Z - 1; z <= Z + 1; z++) for (let x = X - 1; x <= X + 1; x++) { if (!this.isFloor(x, z)) push(x, z, x + 1, z + 1); else { if (this.rooms[this.room[this.i(x, z)]].pit) push(x, z, x + 1, z + 1); const D = this.doorAt.get(this.i(x, z)); if (D && D.open < .8) D.axis === 'x' ? push(x + .44, z, x + .56, z + 1) : push(x, z + .44, x + 1, z + .56); } }
      for (const c of this.cols) if (!c.off && c.y1 > y0 + .3 && c.y0 < y1 && p.x > c.x0 - r && p.x < c.x1 + r && p.z > c.z0 - r && p.z < c.z1 + r) push(c.x0, c.z0, c.x1, c.z1); if (!hit) break;
    }
  }
  walls(ax, az, bx, bz) { // solid metres between two points
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / .25); let s = 0; for (let i = 1; i < n; i++) if (this.solidAt(lerp(ax, bx, i / n), lerp(az, bz, i / n))) s += d / n; return s;
  }
  los(a, b) { return this.walls(a.x, a.z, b.x, b.z) < .2; }
  canWalk(x, z) { return this.isFloor(x, z) && !this.block[this.i(x, z)]; }
  nearestWalk(x, z) { const X = Math.floor(x), Z = Math.floor(z); if (this.canWalk(X, Z)) return [X, Z]; let b = null, bd = 1e9; for (let r = 1; r < 6; r++) { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && this.canWalk(X + i, Z + j)) { const d = Math.hypot(X + i + .5 - x, Z + j + .5 - z); if (d < bd) { bd = d; b = [X + i, Z + j]; } } if (b) return b; } return null; }
  path(ax, az, bx, bz, o = {}) {
    const s = this.nearestWalk(ax, az), e = this.nearestWalk(bx, bz); if (!s || !e) return null; const N = this.W * this.H, S = this.i(...s), E = this.i(...e); if (S === E) return [{ x: e[0] + .5, z: e[1] + .5 }];
    const g = this._g ||= new Float32Array(N), from = this._f ||= new Int32Array(N), st = this._s ||= new Uint8Array(N); g.fill(1e9); st.fill(0); const heap = []; const push = (k, f) => { let i = heap.push([f, k]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break;[heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (; ;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break;[heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t[1]; };
    const h = k => { const dx = Math.abs(k % this.W - e[0]), dz = Math.abs((k / this.W | 0) - e[1]); return Math.max(dx, dz) + .414 * Math.min(dx, dz); }; g[S] = 0; from[S] = -1; push(S, h(S));
    while (heap.length) { const k = pop(); if (st[k]) continue; st[k] = 1; if (k === E) break; const x = k % this.W, z = k / this.W | 0; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dz) continue; const X = x + dx, Z = z + dz; if (!this.canWalk(X, Z)) continue; if (dx && dz && (!this.canWalk(x + dx, z) || !this.canWalk(x, z + dz))) continue; const j = this.i(X, Z); let c = dx && dz ? 1.414 : 1; const D = this.doorAt.get(j); if (D && D.open < .5) { if (D.locked || D.barred) { if (!o.ghost) continue; c += 1; } else c += o.door ?? 2; } if (Math.abs(this.fy[j] - this.fy[k]) > .5) continue; if (o.cost) c += o.cost(X, Z); const q = g[k] + c; if (q < g[j]) { g[j] = q; from[j] = k; push(j, q + h(j)); } } }
    if (!st[E]) return null; const P = []; for (let k = E; k !== -1; k = from[k]) P.push({ x: k % this.W + .5, z: (k / this.W | 0) + .5 }); P.reverse(); P.len = g[E]; return P;
  }
  dispose() { this.group.traverse(o => { if (o.isMesh) { if (!Object.values(this.M).includes(o.material)) { o.material.map?.dispose?.(); o.material.normalMap?.dispose?.(); o.material.dispose?.(); } o.geometry.dispose(); } }); this.group.removeFromParent(); }
}
