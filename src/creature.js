// The thing from the Drop. Body is one smooth-blended SDF skinned to a flat bone set whose joints
// are solved procedurally every frame (two-bone IK for limbs), so it can stalk, lope or swim.
import * as THREE from 'three';
import { mesh } from './sdf.js';
import { clamp, lerp, damp, noise3, rng, smooth } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _q = new THREE.Quaternion();
function basis(dir, ref, out) { // y along dir, z towards ref
  _y.copy(dir).normalize(); _z.copy(ref).addScaledVector(_y, -ref.dot(_y)); if (_z.lengthSq() < 1e-6) _z.set(.01, 0, 1).addScaledVector(_y, -_y.z); _z.normalize(); _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}
const FWD = V(0, 0, 1);
// rest skeleton (metres, facing +z)
const J = { pel: V(0, 1.15, 0), sp: V(0, 1.42, 0), ch: V(0, 1.78, 0), nk: V(0, 2.02, .02), hd: V(0, 2.26, .06) };
const side = s => ({ sh: V(.21 * s, 1.93, 0), el: V(.74 * s, 1.78, -.02), wr: V(1.30 * s, 1.60, 0), fi: V(1.46 * s, 1.55, 0), hp: V(.12 * s, 1.12, 0), kn: V(.16 * s, .60, .05), an: V(.16 * s, .13, -.03), to: V(.17 * s, .04, .2) });
const L = side(1), R = side(-1);
const BONES = [ // name, from, to, ref
  ['pelvis', J.pel, J.sp, FWD], ['spine', J.sp, J.ch, FWD], ['chest', J.ch, J.nk, FWD], ['neck', J.nk, J.hd, FWD], ['head', J.hd, V(0, 2.5, .06), FWD],
  ...[['L', L], ['R', R]].flatMap(([n, s]) => [['ua' + n, s.sh, s.el, FWD], ['fa' + n, s.el, s.wr, FWD], ['ha' + n, s.wr, s.fi, FWD], ['th' + n, s.hp, s.kn, FWD], ['sn' + n, s.kn, s.an, FWD], ['ft' + n, s.an, s.to, UP]]),
];
const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
let shared = null;
function build() {
  const a = v => [v.x, v.y, v.z], c = (p, q, ra, rb, bone, o = {}) => ({ a: a(p), b: a(q), ra, rb, bone: BI[bone], k: .07, ...o }), P = [];
  P.push(c(J.pel, J.sp, .095, .062, 'pelvis', { s: [1.25, 1, .9] }), c(J.sp, J.ch, .062, .12, 'spine', { s: [1.15, 1, .85] }), c(J.ch, J.nk, .135, .075, 'chest', { s: [1.35, 1, .95] }), c(J.nk, J.nk.clone().lerp(J.hd, .66), .052, .044, 'neck'));
  for (let i = 0; i < 7; i++) { // vertebrae
    const y = 1.2 + i * .125; P.push({ a: [0, y, -.085], b: [0, y - .02, -.125], ra: .02, rb: .010, k: .03, bone: BI[y < 1.42 ? 'pelvis' : y < 1.78 ? 'spine' : 'chest'] });
  }
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) { // ribs
    const y = 1.88 - i * .072, w = .165 - i * .014; P.push({ a: [w * s, y, -.02], b: [.05 * s, y - .07, .108 - i * .004], ra: .0135, rb: .010, k: .025, bone: BI[y > 1.76 ? 'chest' : 'spine'] });
    P.push({ a: [w * s * .98, y - .036, .055], b: [w * s * .55, y - .075, .12], ra: .012, rb: .008, k: .04, sub: true });
  }
  for (const [n, s] of [['L', L], ['R', R]]) {
    P.push(c(V(0, 1.95, -.01), s.sh, .055, .055, 'chest'), c(s.sh, s.el, .052, .030, 'ua' + n), c(s.el, s.wr, .036, .021, 'fa' + n), c(s.wr, s.fi, .030, .036, 'ha' + n, { s: [1, .7, 1.2] }), { a: a(s.el), b: a(s.el.clone().add(V(0, .01, -.05))), ra: .026, rb: .012, k: .04, bone: BI['fa' + n] });
    P.push(c(s.hp, s.kn, .078, .042, 'th' + n), c(s.kn, s.an, .044, .024, 'sn' + n), c(s.an, s.to, .032, .034, 'ft' + n, { s: [1.3, .8, 1] }), { a: a(s.kn.clone().add(V(0, .02, .03))), b: a(s.kn.clone().add(V(0, -.03, .035))), ra: .03, rb: .024, k: .04, bone: BI['sn' + n] });
  }
  const dark = (x, y, z) => { const e = Math.abs(x) > .55 ? smooth(.55, 1.25, Math.abs(x)) : y < 1.05 ? 1 - smooth(.1, 1.05, y) : 0, m = .72 + noise3(x * 11, y * 11, z * 11) * .5; return [lerp(.92, .2, e) * m, lerp(.93, .17, e) * m, lerp(.9, .19, e) * m]; };
  const body = mesh(P, { vox: .021, noise: .010, nfreq: 26, bones: BONES.length, color: dark });
  // skull: long, smooth, eyeless; two jaw halves that part vertically
  const skull = mesh([{ a: [0, .05, -.06], b: [0, .19, -.10], ra: .095, rb: .105, s: [.9, 1, 1.1] }, { a: [0, .02, -.05], b: [0, -.07, -.05], ra: .055, rb: .045, k: .08 }, { a: [0, .24, -.12], b: [0, .30, -.24], ra: .075, rb: .035, k: .08 }], { vox: .0125, noise: .008, nfreq: 34, post: (x, y, z, d) => Math.max(d, -(Math.hypot(x / .076, (y - .095) / .135, (z - .035) / .125) - 1) * .06), color: (x, y, z) => { const q = Math.hypot(x / .076, (y - .095) / .135, (z - .035) / .125); return q < 1.12 ? [Math.max(.03, .20 + z * 2.2), .015, .02] : q < 1.3 && z > -.04 ? [.5, .12, .1] : [.85, .84, .82]; } });
  const half = s => mesh([{ a: [0, .0, .055], b: [0, .19, .03], ra: .088, rb: .104, s: [.86, 1, 1.12] }], { vox: .0125, noise: .006, nfreq: 40, post: (x, y, z, d) => Math.max(d, -(Math.hypot(x / .055, (y - .09) / .16, (z - .02) / .10) - 1) * .05, .0015 - x * s), color: (x, y, z) => { const q = Math.hypot(x / .055, (y - .09) / .16, (z - .02) / .10); return q < 1.22 ? [.62, .09, .08] : [.95, .92, .88]; } });
  shared = { body, skull, jl: half(1), jr: half(-1) }; return shared;
}
const toothG = new THREE.ConeGeometry(.0065, 1, 5); toothG.translate(0, .5, 0);

export class Creature extends THREE.Group {
  constructor(M) {
    super(); const S = shared || build(); this.rnd = rng(99);
    this.mat = M.flesh.clone(); this.mat.color.set(0x636c70); this.mat.roughness = 1.35; this.mat.metalness = 0; this.mat.envMapIntensity = 0;
    this.bones = BONES.map(([n, p]) => { const b = new THREE.Bone(); b.name = n; b.position.copy(p); return b; });
    this.skin = new THREE.SkinnedMesh(S.body, this.mat); for (const b of this.bones) this.skin.add(b); this.skin.updateMatrixWorld(true);
    this.skin.bind(new THREE.Skeleton(this.bones)); this.skin.frustumCulled = false; this.skin.castShadow = true; this.add(this.skin);
    this.rest = BONES.map(([, a, b, r]) => basis(b.clone().sub(a), r, new THREE.Quaternion()).invert());
    const hd = this.bones[BI.head], bone = new THREE.MeshStandardMaterial({ color: 0xb9ab86, roughness: .35 });
    const sk = new THREE.Mesh(S.skull, this.mat); sk.castShadow = true; hd.add(sk);
    { const n = 34, T = new THREE.InstancedMesh(toothG, bone, n), m = new THREE.Matrix4(), q = new THREE.Quaternion(); for (let i = 0; i < n; i++) { const r = i % 2, a = i / n * 6.283, k = r ? .66 : .9; q.setFromUnitVectors(UP, V(-Math.cos(a) * .8, -Math.sin(a) * .8, .55 + this.rnd() * .3).normalize()); m.compose(V(Math.cos(a) * .076 * k, .095 + Math.sin(a) * .135 * k, r ? -.055 : -.012), q, V(1, this.rnd.range(.022, .05), 1)); T.setMatrixAt(i, m); } hd.add(T); }
    this.jaw = [1, -1].map(s => {
      const g = new THREE.Group(); g.position.set(.01 * s, 0, -.05); const m = new THREE.Mesh(s > 0 ? S.jl : S.jr, this.mat); m.position.set(-.01 * s, 0, .05); m.castShadow = true; g.add(m);
      const dm = new THREE.Matrix4(), q = new THREE.Quaternion(), n = 26, T = new THREE.InstancedMesh(toothG, bone, n);
      for (let i = 0; i < n; i++) { // teeth follow the split from chin to crown in two staggered rows
        const row = i & 1, a = lerp(-1.25, 1.35, (i + (s > 0 ? 0 : .5)) / n), y = .095 + Math.sin(a) * (.155 - row * .02), z = .045 + Math.cos(a) * (.098 - row * .022), len = lerp(.028, .082, this.rnd()) * (row ? .8 : 1);
        q.setFromUnitVectors(UP, V(-s, (this.rnd() - .5) * .5, .15 + (this.rnd() - .5) * .4).normalize()); dm.compose(V(.030 * s - .01 * s, y, z + .05), q, V(1.15, len, 1.15)); T.setMatrixAt(i, dm);
      }
      T.castShadow = false; g.add(T); hd.add(g); return g;
    });
    const fm = new THREE.MeshStandardMaterial({ color: 0x6b3b3c, roughness: .4, side: THREE.DoubleSide, transparent: true, opacity: .86 }), rm = this.mat;
    this.frill = [1, -1].map(s => {
      const g = new THREE.Group(); g.position.set(.075 * s, .1, -.08); const N = 8, p = [], id = [], rib = [];
      p.push(0, 0, 0); for (let i = 0; i < N; i++) { const a = lerp(-1.0, 1.55, i / (N - 1)), r = (.30 + .10 * Math.sin(i * 2.4)) * (1 - Math.abs(i / (N - 1) - .55) * .5); const e = V(.05 * s + .05 * s * Math.sin(i), Math.sin(a) * r, -Math.cos(a) * r); rib.push(e); p.push(e.x, e.y, e.z); if (i < N - 1) { const a2 = lerp(-1.0, 1.55, (i + .5) / (N - 1)), r2 = r * .62; p.push(.04 * s, Math.sin(a2) * r2, -Math.cos(a2) * r2); } }
      for (let i = 1; i < N * 2 - 1; i++) id.push(0, i, i + 1); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(id); geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, fm));
      for (const e of rib) { const r = new THREE.Mesh(new THREE.ConeGeometry(.007, e.length() * 1.08, 5), bone); r.position.copy(e).multiplyScalar(.5); r.quaternion.setFromUnitVectors(UP, e.clone().normalize()); g.add(r); }
      hd.add(g); return g;
    });
    // fingers: chains of tapered segments
    this.fing = []; const seg = new THREE.CylinderGeometry(.0065, .0105, 1, 6); seg.translate(0, .5, 0); const claw = new THREE.ConeGeometry(.0075, 1, 6); claw.translate(0, .5, 0);
    const fmat = new THREE.MeshStandardMaterial({ color: 0x3a3230, roughness: .4 });
    for (const [n, s, S2] of [['L', 1, L], ['R', -1, R]]) {
      const hb = this.bones[BI['ha' + n]], base = S2.fi.clone().sub(S2.wr); const dir = base.clone().normalize();
      for (let i = 0; i < 5; i++) {
        const thumb = i === 4; let par = new THREE.Group(); par.position.copy(base).multiplyScalar(thumb ? .45 : 1).add(V(0, 0, thumb ? .035 : (i - 1.5) * .024));
        const spread = thumb ? .9 : (i - 1.5) * .17; basis(V(dir.x, dir.y, Math.abs(dir.x) * spread), V(0, 1, 0), par.quaternion); hb.add(par); const ch = [];
        const len = (thumb ? .10 : .155 - Math.abs(i - 1.4) * .016);
        for (let k = 0; k < 3; k++) { const j = new THREE.Group(); if (k) j.position.y = len * (k === 1 ? 1 : .82); const m = new THREE.Mesh(k === 2 ? claw : seg, k === 2 ? bone : fmat); m.scale.set(1.2 - k * .2, len * (k === 0 ? 1 : .82), 1.2 - k * .2); m.castShadow = true; j.add(m); par.add(j); par = j; ch.push(j); }
        this.fing.push(ch);
      }
    }
    // hanging strands from crown and shoulders
    const sm = new THREE.MeshStandardMaterial({ color: 0x0d0a0a, roughness: .85, side: THREE.DoubleSide }); this.str = [];
    for (let i = 0; i < 16; i++) { const l = this.rnd.range(.25, .7), g = new THREE.PlaneGeometry(.011, l, 1, 5); g.translate(0, -l / 2, 0); const m = new THREE.Mesh(g, sm); const onH = i < 9; m.position.set((this.rnd() - .5) * (onH ? .14 : .3), onH ? .2 : .12, onH ? -.14 - this.rnd() * .1 : -.1); m.rotation.y = this.rnd() * 3; (onH ? hd : this.bones[BI.chest]).add(m); this.str.push(m); }
    // Danny's dog tags
    const tag = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .003, 12), M.chrome); tag.rotation.x = Math.PI / 2; tag.position.set(.03, .06, .14); this.bones[BI.chest].add(tag); this.tag = tag;
    this.phase = 0; this.t = 0; this.lope = 0; this.swim = 0; this.open = 0; this.flare = .2; this.speed = 0; this.look = V(0, 0, 1); this.reach = 0; this.tw = 0; this.cock = 0; this.cockT = 0; this.still = 0;
    this.pose = {}; for (const k of ['pel', 'sp', 'ch', 'nk', 'hd', 'hf']) this.pose[k] = V();
    this.want = { lope: 0, swim: 0, open: 0, flare: .2, reach: 0 }; this.tick(.016);
  }
  setBone(n, a, b, ref) { const i = BI[n], bn = this.bones[i]; bn.position.copy(a); basis(_v1.copy(b).sub(a), ref, _q); bn.quaternion.copy(_q).multiply(this.rest[i]); }
  ik(a, t, l1, l2, pole, out) { // returns mid joint; clamps target
    const d = _v2.copy(t).sub(a); let D = d.length(); const mx = (l1 + l2) * .995; if (D > mx) { d.multiplyScalar(mx / D); t.copy(a).add(d); D = mx; } d.normalize();
    const x = clamp((l1 * l1 - l2 * l2 + D * D) / (2 * D), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); const p = _v3.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    return out.copy(a).addScaledVector(d, x).addScaledVector(p, h);
  }
  // speed m/s along +z; look = desired head direction in local space
  tick(dt) {
    const w = this.want, P = this.pose; this.t += dt; const t = this.t;
    this.lope = damp(this.lope, w.lope, 5, dt); this.swim = damp(this.swim, w.swim, 3, dt); this.open = damp(this.open, w.open, w.open > this.open ? 14 : 5, dt); this.flare = damp(this.flare, w.flare, 6, dt); this.reach = damp(this.reach, w.reach, 9, dt);
    const lo = this.lope, sw = this.swim, sp = this.speed, stride = lerp(lerp(1.05, 2.1, lo), 1.5, sw); this.phase = (this.phase + sp * dt / stride) % 1; const ph = this.phase, mv = clamp(sp / .6);
    // twitches: rare, sudden, asymmetric
    if ((this.cockT -= dt) < 0) { this.cockT = lerp(1.6, .35, Math.random()) * (1 + Math.random() * 2); this.cockW = (Math.random() - .5) * 1.5 * (Math.random() < .5 ? 1 : .25); }
    this.cock = damp(this.cock, this.cockW || 0, 16, dt); this.tw = damp(this.tw, Math.random() < dt * 1.3 ? 1 : 0, 9, dt);
    const br = Math.sin(t * 1.35), sway = Math.sin(ph * 6.283), bob = Math.abs(Math.cos(ph * 6.283));
    const mix = (o, u, l, s) => o.set(lerp(lerp(u[0], l[0], lo), s[0], sw), lerp(lerp(u[1], l[1], lo), s[1], sw), lerp(lerp(u[2], l[2], lo), s[2], sw));
    mix(P.pel, [sway * .035 * mv, 1.08 - bob * .035 * mv, -.06], [sway * .03, .90 - bob * .07 * mv, -.42], [sway * .06, .30, -.55]);
    mix(P.sp, [sway * .02 * mv, 1.36 - bob * .03 * mv, -.10], [sway * .05, 1.05 - bob * .05, -.18], [-sway * .04, .37, -.28]);
    mix(P.ch, [-sway * .03 * mv, 1.68 + br * .008, .03], [-sway * .04, 1.05 + bob * .06 * mv, .16], [-sway * .08, .43, .08]);
    mix(P.nk, [-sway * .02 * mv, 1.87 + br * .012, .15], [-sway * .03, 1.06 + bob * .06 * mv, .39], [-sway * .05, .50, .31]);
    mix(P.hd, [this.tw * .03 - sway * .01, 1.97 + br * .012, .36], [0, 1.04 + bob * .03 * mv, .63], [0, .55, .54]);
    this.bow = damp(this.bow || 0, w.bow || 0, 13, dt); if (this.bow > .01) { P.ch.lerp(_v1.set(0, 1.58, .10), this.bow); P.nk.lerp(_v1.set(0, 1.70, .36), this.bow); P.hd.lerp(_v1.set(0, 1.50, .56), this.bow); } P.ch.z += this.reach * .12; P.nk.z += this.reach * .16; P.hd.z += this.reach * .2; P.hd.y += this.reach * .05 * (1 - lo);
    // keep segment lengths honest
    const seg = (a, b, l) => { _v1.copy(b).sub(a).setLength(l); b.copy(a).add(_v1); }; seg(P.pel, P.sp, .27); seg(P.sp, P.ch, .36); seg(P.ch, P.nk, .24); seg(P.nk, P.hd, .24);
    this.setBone('pelvis', P.pel, P.sp, FWD); this.setBone('spine', P.sp, P.ch, FWD_D(P.sp, P.ch)); this.setBone('chest', P.ch, P.nk, FWD_D(P.ch, P.nk)); this.setBone('neck', P.nk, P.hd, FWD_D(P.nk, P.hd));
    // head: forward = look, rolled by twitch
    P.hf.lerp(this.look, 1 - Math.exp(-7 * dt)).normalize(); const ck = this.cock * (1 - (this.bow || 0) * .7), up = _v4.set(Math.sin(ck), Math.cos(ck), -.12); this.setBone('head', P.hd, _v5.copy(P.hd).add(_v6.copy(up).addScaledVector(P.hf, -up.dot(P.hf)).normalize()), P.hf);
    for (const [n, s, f0] of [['L', 1, 0], ['R', -1, .5]]) {
      const q = (ph + f0) % 1, st = lerp(.6, .45, lo), sl = stride * lerp(.5, .42, lo) * mv; let fz, fy;
      if (q < st) { fz = lerp(sl / 2, -sl / 2, q / st); fy = 0; } else { const k = (q - st) / (1 - st); fz = lerp(-sl / 2, sl / 2, k * k * (3 - 2 * k)); fy = Math.sin(k * Math.PI) * lerp(.12, .26, lo); }
      const an = V(lerp(.13, .20, lo) * s, .11 + fy, fz + lerp(-.02, -.42, lo)); if (sw > .01) an.lerp(V(.17 * s, .22 + .1 * Math.sin(ph * 6.283 + f0 * 6.283), -1.25 + .12 * Math.cos(ph * 6.283 + f0 * 6.283)), sw);
      const hp = V(.12 * s, -.03, 0).add(P.pel), kn = this.ik(hp, an, .52, .475, _v7.set(.25 * s, .1, 1), V()); this.setBone('th' + n, hp, kn, FWD); this.setBone('sn' + n, kn, an, FWD);
      const to = an.clone().add(_v7.set(.03 * s, lerp(-.09, .02, clamp(fy * 5)) , .22)); this.setBone('ft' + n, an, to, UP);
      // arms
      const sh = V(.20 * s, .02, -.02).add(P.nk).lerp(V(.2 * s, .03, 0).add(P.ch), .3), hq = (ph + f0 + .5) % 1; const g = V();
      const hang = V(.30 * s + .02 * Math.sin(t * .9 + s), .72 + br * .01 + this.tw * .05, .20 + Math.sin(hq * 6.283) * .22 * mv); let hz, hy; if (hq < .45) { hz = lerp(.5, -.35, hq / .45); hy = 0; } else { const k = (hq - .45) / .55; hz = lerp(-.35, .5, k); hy = Math.sin(k * Math.PI) * .3; }
      g.copy(hang).lerp(V(.27 * s, .10 + hy, .62 + hz), lo); if (sw > .01) g.lerp(V(.42 * s, .30 + .12 * Math.sin(ph * 6.283 + f0 * 6.283), .72 + .42 * Math.cos(ph * 6.283 + f0 * 6.283)), sw);
      g.lerp(V(.20 * s, P.hd.y - .12 + Math.sin(t * 9 + s) * .02, P.hd.z + .62), this.reach);
      const el = this.ik(sh, g, .552, .59, _v7.set(lerp(.4, .9, Math.max(lo, sw)) * s, lerp(-.15, .55, lo), -.9), V()); this.setBone('ua' + n, sh, el, FWD); this.setBone('fa' + n, el, g, FWD);
      const hd = V(.02 * s, lerp(-.16, -.03, Math.max(lo, sw)), lerp(.02, .15, Math.max(lo, sw))).lerp(V(-.03 * s, .02, .16), this.reach); this.setBone('ha' + n, g, g.clone().add(hd), UP_OR(lo, this.reach));
    }
    for (let i = 0; i < 10; i++) { const c = .18 + .16 * Math.sin(t * 1.7 + i * 1.3) + this.tw * .5 * ((i * 7 % 3) / 2) - this.reach * .1 - lo * .1; const ch = this.fing[i], sg = 1; ch[0].rotation.x = -c * .8 * sg; ch[1].rotation.x = -c * 1.3 * sg; ch[2].rotation.x = -c * 1.1 * sg; }
    const o = this.open, trem = o * Math.sin(t * 47) * .03; this.jaw[0].rotation.set(0, o * .95 + trem, -o * .12); this.jaw[1].rotation.set(0, -o * .95 + trem, o * .12);
    const fl = this.flare + Math.sin(t * 23) * .03 * this.flare; this.frill[0].rotation.y = -.15 + fl * 1.15; this.frill[1].rotation.y = .15 - fl * 1.15;
    for (let i = 0; i < this.str.length; i++) { const m = this.str[i]; m.rotation.x = Math.sin(t * 1.1 + i) * .08 - lo * 1.1 - sw * 1.3 - sp * .05; m.rotation.z = Math.sin(t * .8 + i * 2) * .1; }
    this.tag.rotation.z = Math.sin(t * 7) * .2 * mv;
  }
}
const _v1 = V(), _v2 = V(), _v3 = V(), _v4 = V(), _v5 = V(), _v6 = V(), _v7 = V(), _f = V(), _u = V();
function FWD_D(a, b) { _f.copy(b).sub(a).normalize(); return _u.set(0, 0, 1).addScaledVector(_f, -_f.z).lengthSq() < .02 ? _u.set(0, -1, 0) : _u; } // belly direction
function UP_OR(lo, r) { return r > .5 ? UP : FWD; }
