// Signed-distance modelling: smooth-blended capsules meshed with naive surface nets, optional skin weights.
import * as THREE from 'three';
import { noise3, clamp, lerp } from './util.js';

export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
// prim: {a:[x,y,z], b:[x,y,z], ra, rb, k, bone, s:[sx,sy,sz]?, sub?}
function capsule(p, x, y, z) {
  const { a, b } = p, bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l = bx * bx + by * by + bz * bz;
  const t = l ? clamp(((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / l) : 0;
  let dx = x - a[0] - bx * t, dy = y - a[1] - by * t, dz = z - a[2] - bz * t;
  if (p.s) { dx /= p.s[0]; dy /= p.s[1]; dz /= p.s[2]; }
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - lerp(p.ra, p.rb ?? p.ra, t);
}
export function mesh(prims, { vox = .025, pad = .12, noise = 0, nfreq = 9, bones = null, color = null, post = null } = {}) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) if (!p.sub) for (const q of [p.a, p.b]) for (let i = 0; i < 3; i++) {
    const r = Math.max(p.ra, p.rb ?? p.ra) * (p.s ? Math.max(1, p.s[i]) : 1) + pad; lo[i] = Math.min(lo[i], q[i] - r); hi[i] = Math.max(hi[i], q[i] + r);
  }
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / vox) + 1), [nx, ny, nz] = n;
  const f = (x, y, z) => {
    let d = 1e3; for (const p of prims) { const c = capsule(p, x, y, z); if (p.sub) { const k = p.k ?? .03; d = -smin(-d, c, k); } else d = smin(d, c, p.k ?? .06); }
    if (noise && d < .1) d += (noise3(x * nfreq, y * nfreq, z * nfreq) - .5) * noise; return post ? post(x, y, z, d) : d;
  };
  const V = new Float32Array(nx * ny * nz); let i = 0;
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) V[i++] = f(lo[0] + x * vox, lo[1] + y * vox, lo[2] + z * vox);
  const idx = new Int32Array(nx * ny * nz).fill(-1), pos = [], tri = [], sx = 1, sy = nx, sz = nx * ny;
  const C = [0, sx, sy, sx + sy, sz, sz + sx, sz + sy, sz + sx + sy], O = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const b = x + y * sy + z * sz; let m = 0; for (let c = 0; c < 8; c++) if (V[b + C[c]] < 0) m |= 1 << c;
    if (m === 0 || m === 255) continue; let ax = 0, ay = 0, az = 0, k = 0;
    for (const [p, q] of E) { const s = (m >> p) & 1, t = (m >> q) & 1; if (s === t) continue; const v0 = V[b + C[p]], v1 = V[b + C[q]], g = v0 / (v0 - v1); ax += lerp(O[p][0], O[q][0], g); ay += lerp(O[p][1], O[q][1], g); az += lerp(O[p][2], O[q][2], g); k++; }
    idx[b] = pos.length / 3; pos.push(lo[0] + (x + ax / k) * vox, lo[1] + (y + ay / k) * vox, lo[2] + (z + az / k) * vox);
  }
  const quad = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; fl ? tri.push(a, c, b, a, d, c) : tri.push(a, b, c, a, c, d); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const b = x + y * sy + z * sz, s = V[b] < 0;
    if (s !== V[b + sx] < 0) quad(idx[b - sy - sz], idx[b - sz], idx[b], idx[b - sy], !s);
    if (s !== V[b + sy] < 0) quad(idx[b - sx - sz], idx[b - sx], idx[b], idx[b - sz], !s);
    if (s !== V[b + sz] < 0) quad(idx[b - sx - sy], idx[b - sy], idx[b], idx[b - sx], !s);
  }
  const g = new THREE.BufferGeometry(), nv = pos.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), e = vox * .6;
  for (let v = 0; v < nv; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; let a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e); const l = Math.hypot(a, b, c) || 1;
    nor[v * 3] = a /= l; nor[v * 3 + 1] = b /= l; nor[v * 3 + 2] = c /= l;
    uv[v * 2] = (Math.abs(a) > Math.abs(c) ? z : x) * 1.6; uv[v * 2 + 1] = (Math.abs(b) > .8 ? z : y) * 1.6;
    // cheap cavity shading: sample the field along the normal
    const ao = clamp(f(x + a * .07, y + b * .07, z + c * .07) / .07, .15, 1); const t = color ? color(x, y, z, a, b, c) : [1, 1, 1]; col[v * 3] = t[0] * ao; col[v * 3 + 1] = t[1] * ao; col[v * 3 + 2] = t[2] * ao;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(tri);
  if (bones) {
    const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4), w = new Float32Array(bones);
    for (let v = 0; v < nv; v++) {
      w.fill(0); for (const p of prims) if (!p.sub) { const d = Math.max(.004, capsule(p, pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]) + .03); w[p.bone] = Math.max(w[p.bone], 1 / (d * d * d)); }
      let tot = 0; for (let j = 0; j < 4; j++) { let b = 0; for (let q = 1; q < bones; q++) if (w[q] > w[b]) b = q; si[v * 4 + j] = b; sw[v * 4 + j] = w[b]; tot += w[b]; w[b] = 0; }
      for (let j = 0; j < 4; j++) sw[v * 4 + j] /= tot;
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  }
  return g;
}
