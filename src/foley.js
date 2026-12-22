// Footsteps, handling sounds and room acoustics, built from small physical models rather than beeps and noise:
//  - every object is one fixed bank of resonances; each hit lands somewhere else on it, so repeats vary but stay the same object
//  - a step is heel, then toe, then scuff; how hard and how long the boot stays in contact depends on the gait
//  - water is a burst plus many small rising bubbles; rust is stick-slip friction driving the metal it is part of
import { rng, clamp, lerp } from './util.js';
const TAU = Math.PI * 2;
export const GAIT = ['soft', 'walk', 'run'];

export function* buildFoley(S) {
  const sr = S.ctx.sampleRate, R = rng(4117), N = () => R() * 2 - 1, ln = s => Math.max(1, Math.floor(s * sr)), out = s => new Float32Array(ln(s));
  const add = (o, x, at = 0, g = 1) => { const k = Math.floor(at * sr); for (let i = 0; i < x.length && i + k < o.length; i++) if (i + k >= 0) o[i + k] += x[i] * g; return o; };
  // resonance bank: modes = [[freq, decay per second, gain]]
  const ring = (modes, exc, dur) => { const n = ln(dur), y = new Float32Array(n); for (const [f, d, g] of modes) { if (f > sr * .42 || Math.abs(g) < 1e-4) continue; const r = Math.exp(-d / sr), a = 2 * r * Math.cos(TAU * f / sr), b = -r * r, k = g * Math.sin(TAU * f / sr); let y1 = 0, y2 = 0; for (let i = 0; i < n; i++) { const v = a * y1 + b * y2 + (i < exc.length ? exc[i] * k : 0); y2 = y1; y1 = v; y[i] += v; } } const fd = Math.floor(n * .35); for (let i = n - fd; i < n; i++) y[i] *= ((n - i) / fd) ** 2; return y; };
  const pulse = (ms, g = 1) => { const n = Math.max(2, Math.round(ms * sr / 1000)), x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = g * Math.sin(Math.PI * i / n) ** 2 / Math.sqrt(n); return x; };
  // band-limited noise with an envelope; f may be a function of time
  const hiss = (dur, f, q, env) => { const x = out(dur); let l = 0, b = 0; for (let i = 0; i < x.length; i++) { const t = i / sr, fr = Math.min(typeof f === 'function' ? f(t) : f, sr / 6.5), g = 2 * Math.sin(Math.PI * fr / sr), h = N() - l - b / q; b += g * h; l += g * b; x[i] = b * env(t); } return x; };
  const low = (dur, f, env) => { const x = out(dur), k = 1 - Math.exp(-TAU * f / sr); let y = 0, z = 0; for (let i = 0; i < x.length; i++) { y += k * (N() - y); z += k * (y - z); x[i] = z * 5 * env(i / sr); } return x; };
  const ed = (d, a = .001) => t => Math.min(1, t / a) * Math.exp(-t * d), bell = d => t => Math.sin(Math.PI * clamp(t / d)) ** 1.5;
  // grit: crackle of many tiny impacts
  const grit = (dur, rate, f0, f1, env) => { const x = out(dur); let t = 0; for (; ;) { t += -Math.log(1 - R()) / rate; if (t >= dur) break; const f = lerp(f0, f1, R()), d = f * .5, a = env(t) * R() ** 2, n = ln(Math.min(.012, 5 / d)), k = Math.floor(t * sr), p = R() * TAU; for (let i = 0; i < n && i + k < x.length; i++) x[i + k] += a * Math.sin(TAU * f * i / sr + p) * Math.exp(-d * i / sr); } return x; };
  // bubbles ring at a pitch set by their size and rise as they near the surface
  const bubbles = (dur, n, f0, f1, when, amp = 1) => { const x = out(dur); for (let b = 0; b < n; b++) { const f = f0 * Math.pow(f1 / f0, R()), t0 = when(R()) * dur, d = 14 + f * .045, up = R.range(.4, 2.2) * d * .12, a = amp * R() * Math.pow(f0 / f, .45), m = ln(Math.min(.25, 5.5 / d)), k = Math.floor(t0 * sr); for (let i = 0; i < m && i + k < x.length; i++) { const t = i / sr; x[i + k] += a * Math.min(1, t * 900) * Math.sin(TAU * f * (t + up * t * t * .5)) * Math.exp(-t * d); } } return x; };
  // rusted friction: irregular slips kick the resonances of whatever is being turned
  const rub = (dur, modes, f, env, jit = .3) => { const e = out(dur); let ph = 0, a = 1; for (let i = 0; i < e.length; i++) { const t = i / sr; ph += f(t) * (1 + N() * .02) / sr; if (ph >= 1) { ph -= 1 + N() * jit * .5; a = R.range(.4, 1); e[i] += a * env(t); } e[i] += N() * .015 * env(t); } return ring(modes, e, dur); };
  // rectangular steel plate: modes thicken with pitch, and a strike off-centre feeds a different share of each
  const plate = (f0, asp, max, damp) => { const m = []; for (let a = 1; a < 9; a++) for (let b = 1; b < 9; b++) { const f = f0 * (a * a + b * b * asp) / (1 + asp) * (1 + (R() - .5) * .05); if (f < max) m.push({ f, d: damp(f), a, b, w: 1 / Math.pow(f / f0, .12) }); } return m.sort((p, q) => p.f - q.f).slice(0, 34); };
  const strike = (P, spread = 1) => { const x = .5 + (R() - .5) * .75 * spread, y = .5 + (R() - .5) * .75 * spread; return P.map(m => [m.f, m.d, m.w * Math.sin(m.a * Math.PI * x) * Math.sin(m.b * Math.PI * y)]); };
  const bar = (f0, n, d, br = 1) => Array.from({ length: n }, (_, i) => { const k = (i + 1.5) ** 2 / 2.25; return { f: f0 * k * (1 + (R() - .5) * .04), d: d * (1 + i * .55), a: i + 1, b: 1, w: br / (1 + i * .45) }; }); // struck bar or rod
  const hit = (P, ms, dur, g = 1) => ring(strike(P), pulse(ms, g), dur);
  // level by ear-weighted loudness of the loudest 40 ms, so every surface and gait sits where it should
  const bassOf = n => /^(ov_glass|ov_wet|ov_rust|ov_paper|ov_blood|cloth|clink|runoff|paper|unfold|throw|glass|ratchet|switch|get_)/.test(n) ? .15 : /^(grate|tile)/.test(n) ? .22 : /^(plate|tile|locker|button|toggle|tape|wheel)/.test(n) ? .32 : .42; // most of a sound's energy must sit where small speakers and ears can find it
  const keep = (name, x, target = .13, cap = .92) => { { const k2 = 1 - Math.exp(-TAU * 420 / sr), lo = new Float32Array(x.length); let p = 0, q = 0, el = 0, eh = 0; for (let i = 0; i < x.length; i++) { p += k2 * (x[i] - p); q += k2 * (p - q); lo[i] = q; } p = q = 0; for (let i = x.length - 1; i >= 0; i--) { p += k2 * (lo[i] - p); q += k2 * (p - q); lo[i] = q; } for (let i = 0; i < x.length; i++) { el += lo[i] ** 2; eh += (x[i] - lo[i]) ** 2; } const sh = bassOf(name), g = Math.min(1, Math.sqrt(sh / (1 - sh) * eh / (el + 1e-12))); for (let i = 0; i < x.length; i++) x[i] += lo[i] * (g - 1); }
    let l = 0, pk = 0, e = 0, mx = 0; const k = 1 - Math.exp(-TAU * 320 / sr), w = ln(.04), q = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { l += k * (x[i] - l); const h = x[i] - l * .9; q[i] = h * h; e += q[i] - (i >= w ? q[i - w] : 0); if (e > mx) mx = e; } let g = target / Math.sqrt(mx / w + 1e-12); for (const v of x) pk = Math.max(pk, Math.abs(v)); if (pk * g > cap) { for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g / cap * .9) * cap; g = 1; } const f = ln(.006), n = x.length, b = S.ctx.createBuffer(1, n, sr), dd = b.getChannelData(0); for (let i = 0; i < n; i++) dd[i] = x[i] * g * Math.min(1, (n - i) / f); (S.B[name] ||= []).push(b); };

  // ---- the station's materials ----
  const DECK = plate(72, 1.7, 5600, f => 10 + f * .015), GRATE = [...plate(128, 3.1, 3800, f => 10 + f * .012), ...bar(610, 6, 10, 1)], SHEET = plate(88, 1.4, 6500, f => 6 + f * .010), HULL = plate(41, 1.3, 1900, f => 4 + f * .014), PIPE = bar(104, 9, 3.4), IRON = bar(188, 7, 7), BRASS = bar(1370, 6, 26), GLASS = bar(1880, 6, 20), KEYS = [2350, 2790, 3320, 4180].map(f => bar(f, 4, 17)), CAN = plate(430, 1.2, 7200, f => 28 + f * .011), TILE = [{ f: 112, d: 62, a: 1, b: 1, w: 1 }, { f: 236, d: 80, a: 1, b: 2, w: .25 }, { f: 640, d: 105, a: 1, b: 3, w: 1 }, { f: 1450, d: 165, a: 3, b: 1, w: 1.1 }, { f: 2700, d: 220, a: 3, b: 3, w: .8 }];
  const VAR = 6;
  // [contact ms, toe delay s, heel gain, toe gain, scuff]
  const G = { soft: [3.4, .125, .32, .30, 1.0], walk: [1.5, .088, 1, .55, .42], run: [.9, .050, 1.7, 1.15, .55] };
  for (const [gi, g] of GAIT.entries()) {
    const [ms, dt, hg, tg, sc] = G[g];
    for (let v = 0; v < VAR; v++) {
      const jit = R.range(.88, 1.12), t2 = dt * jit;
      { // steel deck plate: hollow boom under a rubber sole; now and then the plate is loose on its frame
        const o = out(.72); add(o, hit(DECK, ms, .7, hg)); add(o, hit(DECK, ms * 1.25, .6, tg), t2); add(o, low(.1, 900, ed(48)), 0, .055 * hg); add(o, grit(.05, 2600, 900, 3800, ed(70)), 0, .16 * hg); add(o, grit(.16, 900, 1200, 4200, bell(.16)), t2 * .3, .10 * sc); add(o, hiss(.2, 1500, .8, bell(.2)), t2 * .6, .012 * sc); if (v % 3 === 2 && gi) for (let i = 0, t = t2 + .03; i < 4; i++) { add(o, hit(SHEET, 1, .12, .22 * tg * Math.pow(.62, i)), t); t += .034 * Math.pow(.8, i); } keep('plate_' + g, o); }
      { // open bar grating: rattles in its seat and rings
        const o = out(.62); add(o, hit(GRATE, ms * .72, .55, hg)); add(o, hit(GRATE, ms * .85, .5, tg), t2); let t = .012; for (let i = 0; i < 3 + gi * 2; i++) { add(o, hit(GRATE, .8, .22, .34 * hg * Math.pow(.66, i)), t); t += R.range(.012, .030); } add(o, grit(.13, 700, 2200, 6200, ed(26)), .004, .07 * hg); add(o, grit(.15, 420, 1800, 5200, bell(.15)), t2, .05 * sc); keep('grate_' + g, o); }
      { // vinyl tile over steel: short, dull, a little tacky with damp
        const o = out(.42); add(o, ring(strike(TILE, .4), pulse(ms * .9, hg), .3)); add(o, ring(strike(TILE, .4), pulse(ms, tg), .25), t2); add(o, hit(DECK, ms * 2.2, .35, .09 * hg)); add(o, grit(.05, 3000, 1300, 5200, ed(85)), 0, .22 * hg); add(o, grit(.05, 2600, 1500, 5600, ed(80)), t2, .16 * tg); add(o, grit(.12, 1300, 1700, 5200, ed(34)), 0, .06 * hg); add(o, hiss(.13, t => 1100 + 900 * t / .13, 2.2, bell(.13)), t2 + .03, .020 * sc); if (v % 3 === 1) add(o, rub(.09, [[1250, 90, 1], [1870, 120, .6]], () => 620 + R() * 60, bell(.09)), t2 + .05, .02 * sc); keep('tile_' + g, o); }
      { // knee-deep water: push, plunge, bubbles, run-off
        const s = [.55, 1, 1.5][gi], D = [1.0, 1.0, .9][gi], o = out(D); add(o, hiss(D, t => 380 + 1300 * Math.exp(-t * 9) + 260 * Math.sin(t * 31 + v), 1.1, t => Math.min(1, t / (.03 / s)) * Math.exp(-t * 6.5)), 0, .085 * s); add(o, low(.35, 210, ed(12, .012)), 0, .26 * s); add(o, bubbles(D, 26 + gi * 16, 330, 2600, u => .03 + u * u * .7), 0, .085); add(o, bubbles(D, 5, 120, 300, u => .06 + u * .22), 0, .20 * s); add(o, hiss(.5, t => 2600 - 1700 * t, 1.4, bell(.5)), .22, .012 * s); add(o, bubbles(D, 9, 900, 3200, u => .5 + u * .45), 0, .05); keep('water_' + g, o); }
    } yield;
  }
  for (let v = 0; v < 5; v++) {
    { const o = out(.42); add(o, hiss(.17, t => 520 + 1500 * t / .17, 3.2, bell(.17)), .02, .06); add(o, bubbles(.4, 13, 260, 1500, u => .05 + u * .4), 0, .11); add(o, hiss(.1, t => 1900 - 6000 * t, 2.6, bell(.1)), .17, .035); add(o, bubbles(.4, 4, 1300, 3000, u => .6 + u * .35), 0, .05); keep('ov_wet', o); } // water in the boots
    { const o = out(.55); let t = 0; for (let i = 0; i < 30; i++) { t += -Math.log(1 - R()) * .009; const f = R.range(2600, 9200); add(o, ring([[f, 55 + f * .012, 1], [f * 1.53, 90 + f * .02, .5]], pulse(.35, R() ** 1.5), .07), t); } add(o, grit(.3, 2600, 2600, 9000, ed(13)), 0, .28); add(o, low(.06, 1500, ed(60)), 0, .06); keep('ov_glass', o); } // broken tank glass underfoot
    { const o = out(.6); add(o, low(.3, 330, ed(17, .008)), 0, .5); add(o, hiss(.32, t => 260 + 700 * Math.abs(Math.sin(t * 17 + v)), 4, bell(.32)), .02, .16); add(o, bubbles(.6, 17, 150, 820, u => .04 + u * .6), 0, .2); add(o, hiss(.09, t => 700 + 9000 * t, 5, bell(.09)), .30 + R() * .05, .07); keep('ov_flesh', o); } // stepping in the growth
    { const o = out(.38); add(o, grit(.3, 1500, 1500, 5600, t => bell(.3)(t) * (.5 + .5 * Math.sin(t * 44 + v) ** 2)), 0, .6); add(o, grit(.2, 240, 420, 1100, ed(14)), .01, .5); keep('ov_rust', o); } // flakes of rust breaking under the tread
    { const o = out(.42); add(o, grit(.3, 1100, 1300, 6200, t => (.25 + .75 * Math.sin(t * 24 + v) ** 2) * bell(.3)(t)), .01, .5); add(o, hiss(.3, t => 2300 + 900 * Math.sin(t * 27), .9, bell(.3)), .01, .07); keep('ov_paper', o); } // loose sheets
    { const o = out(.45); add(o, hiss(.12, t => 480 + 900 * t / .12, 3, bell(.12)), .01, .07); let t = .16; for (let i = 0; i < 9; i++) { add(o, bubbles(.05, 1, 500, 1500, () => .05), t, .5 * Math.pow(.86, i)); t += R.range(.012, .024); } add(o, hiss(.12, t => 1500 + 9000 * t, 3, bell(.12)), .16, .03); keep('ov_blood', o); } // half-dried, and it holds on to the sole
    { const o = out(.36); add(o, hiss(.3, t => 950 + 420 * Math.sin(t * 21 + v * 2), .7, t => bell(.3)(t) * (.55 + .45 * Math.sin(t * 60 + v) ** 2)), 0, .05); add(o, grit(.28, 260, 900, 2600, bell(.28)), 0, .04); keep('cloth', o); } // canvas suit
    { const o = out(.3); for (let i = 0; i < 2 + v % 2; i++) add(o, hit(GLASS, .5, .24, 1 - i * .35), i * R.range(.03, .06)); keep('clink', o); } // bottles in a pocket
    { const o = out(.8); add(o, bubbles(.8, 3, 700, 2300, u => .02 + u * .8), 0, 1); keep('runoff', o); } yield;
  }

  // ---- doors: latch, seal, rollers on a dirty track, stop ----
  const latch = g => { const o = out(.5); add(o, hit(IRON, .9, .4, g)); add(o, hit(SHEET, .7, .3, .5 * g), .022); add(o, hit(IRON, .8, .35, .6 * g), .055); return o; };
  const rollers = (dur, r0, r1) => { const o = out(dur + .3); let t = 0; while (t < dur) { const u = t / dur; add(o, hit(SHEET, .9, .16, R.range(.12, .34) * Math.sin(Math.PI * clamp(u * .96 + .04)) ** .5), t); t += 1 / lerp(r0, r1, u) * R.range(.7, 1.3); } add(o, low(dur, 260, bell(dur)), 0, .30); add(o, rub(dur, strike(SHEET).slice(0, 12), t => 92 + 40 * Math.sin(t * 7), bell(dur)), 0, .05); return o; };
  for (let v = 0; v < 4; v++) {
    { const o = out(1.7); add(o, latch(1)); add(o, hiss(.34, t => 3600 - 3400 * t, .8, ed(9, .015)), .05, .075); add(o, rollers(.46, 26, 40), .11, .8); add(o, hit(HULL, 1.6, 1, 1.5), .60); add(o, hit(SHEET, 1.2, .5, .55), .605); keep('door_open', o, .15); }
    { const o = out(1.9); add(o, rollers(.40, 40, 28), 0, .8); add(o, hit(HULL, 1.3, 1.4, 2.6), .43); add(o, hit(SHEET, 1, .6, 1), .432); add(o, latch(.75), .50); add(o, hiss(.42, t => 1500 + 1700 * t, .8, ed(10, .02)), .56, .05); keep('door_close', o, .16); }
    { const o = out(.95); let t = 0; for (let i = 0; i < 4; i++) { add(o, hit(IRON, .9, .22, R.range(.5, 1)), t); add(o, hit(SHEET, 1, .3, .28), t + .012); t += R.range(.075, .14); } add(o, hit(HULL, 4, .5, .9), t + .06); keep('door_locked', o); }
    { const o = out(.85); add(o, hit(CAN, .7, .12, .7)); add(o, rub(.36, strike(SHEET).slice(3, 18), t => 150 + 260 * t + 40 * Math.sin(t * 40), bell(.36)), .05, .16); for (let i = 0; i < 4; i++) add(o, hit(SHEET, 1.3, .4, .22 * Math.pow(.6, i)), .36 + i * .045); keep('locker_open', o, .10); }
    { const o = out(.95); add(o, rub(.16, strike(SHEET).slice(3, 16), t => 420 - 900 * t, bell(.16)), 0, .12); add(o, hit(SHEET, 1.5, .75, 1.3), .15); add(o, hit(CAN, .7, .15, .6), .165); for (let i = 0; i < 4; i++) add(o, hit(SHEET, .8, .2, .20 * Math.pow(.62, i)), .20 + i * .03); keep('locker_close', o, .11); } yield;
  }
  // ---- things in the hand ----
  for (let v = 0; v < 3; v++) {
    { const o = out(.55); add(o, hit(GLASS, .6, .3, .7)); add(o, hit(BRASS, .7, .3, .6), .03); add(o, hit(BRASS, .6, .3, .5), .19); add(o, hiss(.16, 1300, .8, bell(.16)), .05, .03); keep('get_fuse', o, .09); }
    { const o = out(.7); for (let i = 0; i < 7; i++) add(o, hit(KEYS[(i * 3 + v) % 4], .35, .28, R.range(.3, 1)), i * R.range(.045, .075)); add(o, hiss(.2, 1000, .8, bell(.2)), .3, .03); keep('get_key', o, .08); }
    { const o = out(.75); add(o, hit(CAN, 1, .22, .8)); add(o, hit(CAN, .8, .2, .5), .09); add(o, hiss(.26, t => 2600 + 1700 * Math.sin(t * 90), 1.4, bell(.26)), .12, .05); add(o, hit(CAN, 1.3, .22, .7), .42); keep('get_reel', o, .09); }
    { const o = out(.5); add(o, hit(GLASS, .8, .35, 1)); add(o, hiss(.18, 1150, .8, bell(.18)), .04, .035); add(o, hit(GLASS, .5, .2, .35), .20); keep('get_bottle', o, .09); }
    { const o = out(.8); add(o, hit(CAN, 1.2, .3, 1)); for (let i = 0; i < 6; i++) add(o, hit(BRASS, .4, .08, .35), .16 + i * .06 * R.range(.8, 1.2)); add(o, hiss(.2, 1100, .8, bell(.2)), .5, .03); keep('get_can', o, .09); }
    { const o = out(.7); add(o, hit(TILE, 2, .2, .8)); add(o, hit(CAN, .8, .16, .4), .05); add(o, hit(BRASS, .5, .2, .4), .28); add(o, hiss(.2, 1000, .8, bell(.2)), .1, .035); keep('get_tool', o, .09); }
    { const o = out(1.4); add(o, rub(.32, strike(IRON), t => 210 + 60 * Math.sin(t * 20), bell(.32)), 0, .10); add(o, hit(IRON, 1.6, 1, 1.2), .30); add(o, hit(PIPE, 2, 1, .5), .31); add(o, hiss(.2, 900, .8, bell(.2)), .45, .03); keep('get_iron', o, .11); }
    { const o = out(.6); add(o, grit(.42, 900, 1500, 6800, t => (.3 + .7 * Math.sin(t * 19 + v) ** 2) * bell(.42)(t)), 0, .6); add(o, hiss(.4, t => 3200 + 1300 * Math.sin(t * 23), 1, t => bell(.4)(t) * (.4 + .6 * Math.sin(t * 33 + v) ** 2)), 0, .10); keep('paper', o, .06); }
    { const o = out(1.0); for (let i = 0; i < 4; i++) add(o, grit(.2, 1600, 1100, 6000, ed(16)), i * .2 * R.range(.85, 1.15), .7); add(o, hiss(.9, t => 2200 + 1500 * Math.sin(t * 14), .9, t => bell(.9)(t) * (.3 + .7 * Math.sin(t * 15) ** 2)), 0, .10); keep('unfold', o, .07); }
    // controls
    { const o = out(.16); add(o, hit(BRASS, .5, .08, 1)); add(o, hit(TILE, .9, .1, .7), .004); add(o, hit(BRASS, .4, .06, .4), .045); keep('switch', o, .085); }
    { const o = out(.22); add(o, hit(TILE, 1.1, .12, 1)); add(o, hit(CAN, .5, .06, .25), .003); add(o, hit(TILE, .8, .1, .4), .07); keep('button', o, .08); }
    { const o = out(.6); add(o, hit(IRON, 1.1, .3, 1)); add(o, hit(TILE, 1.6, .2, 1.4), .003); add(o, hit(SHEET, 2, .5, .6), .006); add(o, hit(IRON, .7, .2, .35), .06); keep('toggle', o, .12); }
    { const o = out(1.3); let t = 0; for (let i = 0; i < 9; i++) { add(o, hit(IRON, .6, .1, .35 + i * .03), t); t += .038 * R.range(.9, 1.1); } add(o, rub(.36, strike(IRON), t => 120 + 200 * t, bell(.36)), 0, .08); add(o, hit(HULL, 2.5, .9, 2.4), t + .02); add(o, hit(IRON, 1.2, .5, 1.3), t + .02); keep('lever', o, .16); }
    { const o = out(.85); add(o, hit(TILE, 2, .2, 1)); add(o, hit(CAN, 1.1, .2, .8), .008); add(o, hit(IRON, .7, .15, .4), .05); add(o, hiss(.6, t => 300 + 500 * Math.min(1, t * 2.4), 3, t => Math.min(1, t * 6) * bell(.6)(t)), .1, .05); add(o, hit(CAN, .7, .15, .35), .20); keep('tapeon', o, .10); }
    yield;
  }
  // clockwork lamp: pawl on a small brass gear, with the spring taking up behind it
  for (let v = 0; v < 6; v++) { const o = out(.24); for (let i = 0; i < 3; i++) { add(o, hit(BRASS, .35, .09, .9), i * .058 * R.range(.95, 1.05)); add(o, hit(CAN, .5, .05, .35), i * .058 + .003); } add(o, rub(.2, [[340, 40, 1], [505, 50, .8], [1210, 70, .4]], t => 95 + 60 * t, bell(.2)), 0, .05); keep('ratchet', o, .075); }
  // ---- seized valves and hatch wheels: metal complaining, water moving in the pipe behind it ----
  for (let v = 0; v < 5; v++) {
    { const f0 = R.range(74, 118), o = out(1.35); add(o, rub(1.0, [...strike(PIPE).slice(0, 8), ...strike(IRON).slice(0, 5)], t => f0 * (1 + .5 * Math.sin(t * 3.1 + v)) + 24 * Math.sin(t * 27), t => bell(1)(t) * (.55 + .45 * Math.sin(t * 13 + v)), .5), 0, .5); add(o, rub(.5, [[1130 + v * 60, 34, 1], [1720, 42, .7], [2660, 60, .35]], t => 540 + 260 * Math.sin(t * 8 + v), bell(.5)), R.range(.1, .5), .035); add(o, bubbles(1.3, 16, 130, 620, u => .1 + u * .85), 0, .06); add(o, hit(IRON, 1.4, .4, .5), .98); keep('valve_turn', o, .13); }
    { const o = out(1.0); add(o, rub(.7, strike(IRON), t => 128 + 70 * Math.sin(t * 5 + v), bell(.7), .4), 0, .34); for (let i = 0; i < 3; i++) add(o, hit(SHEET, .9, .25, .4), .2 + i * .21); keep('wheel_turn', o, .12); }
    yield;
  }
  { const o = out(4.5); add(o, hit(PIPE, 4, 2.5, 2.4)); add(o, hit(HULL, 5, 2, 1.6), .02); add(o, hiss(4.4, t => 420 + 900 * Math.min(1, t * 1.5) + 120 * Math.sin(t * 9), 1.3, t => Math.min(1, t * 2.4) * Math.exp(-t * .95)), .12, .16); add(o, bubbles(4.4, 120, 140, 1100, u => u * u), .1, .10); keep('valve_open', o, .15); }
  { const o = out(3.4); add(o, latch(1.4)); add(o, rollers(1.5, 9, 16), .25, 1.4); add(o, rub(1.6, strike(HULL), t => 46 + 18 * Math.sin(t * 4), bell(1.6)), .2, .3); add(o, hit(HULL, 6, 2, 4), 1.86); add(o, hit(PIPE, 3, 1.5, .8), 1.88); keep('gate_open', o, .18); }
  { const o = out(2.2); add(o, rollers(.9, 14, 22), .06, 1); add(o, rub(.9, strike(SHEET).slice(0, 16), t => 180 + 60 * Math.sin(t * 9), bell(.9)), .05, .07); add(o, hit(CAN, 1, .1, .5)); add(o, hit(HULL, 4, 1, 1.8), 1.0); add(o, hit(SHEET, 1.4, .5, .6), 1.01); keep('lift_door', o, .14); }
  { const o = out(2.4); add(o, hit(HULL, 5, 1.8, 2.4)); add(o, hit(IRON, 1.4, .6, .8), .01); add(o, rub(1.1, strike(PIPE), t => 60 + 30 * Math.sin(t * 6), bell(1.1)), .25, .16); add(o, hit(IRON, 1, .4, .5), 1.4); keep('lift_far', o, .13); }
  { const o = out(2.6); add(o, rub(.5, strike(IRON), t => 140 + 60 * Math.sin(t * 8), bell(.5)), 0, .16); add(o, hit(HULL, 3, 1.8, 3.4), .52); add(o, hit(IRON, 1.2, .8, 1), .525); for (let i = 0; i < 3; i++) add(o, hit(IRON, .9, .25, .7), .85 + i * .17); add(o, hiss(.8, t => 2600 - 1500 * t, .8, ed(5, .02)), 1.3, .07); keep('hatch', o, .17); } yield;
  // bottles: the crack, then pieces skating off
  for (let v = 0; v < 4; v++) { const o = out(1.35); add(o, grit(.09, 5200, 2400, 9500, ed(40)), 0, .9); add(o, low(.05, 2600, ed(70)), 0, .25); add(o, hit(GLASS, .4, .3, 1.4)); let t = .02; for (let i = 0; i < 34; i++) { t += -Math.log(1 - R()) * (.012 + i * .0016); const f = R.range(2300, 8800); add(o, ring([[f, 26 + f * .006, 1], [f * 1.61, 50 + f * .01, .45]], pulse(.3, .8 * R() * Math.exp(-t * 1.6)), .2), t); } keep('glass_break', o, .17); }
  for (let v = 0; v < 3; v++) { const o = out(1.2); add(o, hiss(1, t => 500 + 2600 * Math.exp(-t * 8), .9, ed(7, .004)), 0, .16); add(o, low(.3, 260, ed(13)), 0, .4); add(o, bubbles(1.2, 60, 260, 2400, u => .04 + u * u * .8), 0, .12); keep('plunge', o, .16); }
  for (let v = 0; v < 3; v++) { const o = out(.5); add(o, hiss(.34, t => 420 + 1500 * bell(.34)(t), 1.3, bell(.34)), 0, .1); add(o, hiss(.24, 1100, .7, bell(.24)), 0, .03); keep('throw', o, .06); }
  for (let v = 0; v < 3; v++) { const o = out(.6); add(o, hiss(.45, t => 800 + 300 * Math.sin(t * 17), .7, t => bell(.45)(t) * (.5 + .5 * Math.sin(t * 38) ** 2)), 0, .06); add(o, rub(.13, [[430, 60, 1], [790, 80, .5]], () => 58 + R() * 10, bell(.13)), .16, .05); add(o, hit(DECK, 9, .3, .12), .30); keep('crouch', o, .05); }
  yield;
}

// ---- rooms -----------------------------------------------------------------
// name: [seconds, brightness at start, brightness at end, resonances, flutter spacing ms, level]
const ROOMS = {
  corridor: [2.0, 5200, 900, [71, 108, 171, 263, 349], 11.6, 1.0], steel: [1.5, 4600, 900, [58, 93, 141, 207], 19, .9], tiled: [1.05, 7800, 2600, [122, 187, 266], 15, .85], cabin: [.42, 3000, 700, [96, 152], 9, .75],
  hall: [3.0, 4800, 800, [38, 61, 97], 31, 1.0], flooded: [2.6, 3400, 1300, [52, 84, 133], 27, 1.1], shaft: [5.6, 3000, 380, [27, 41, 66, 88], 47, 1.25], locker: [.16, 2600, 1400, [212, 331, 498, 760], 3.1, .7],
};
export function buildRooms(S) {
  const c = S.ctx, sr = c.sampleRate, Z = {}; for (const [name, [L, b0, b1, res, fl, lv]] of Object.entries(ROOMS)) { const n = Math.floor(sr * L * 1.05), ir = c.createBuffer(2, n, sr), r = rng(name.length * 131 + 7); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; const k60 = 6.9 / L; for (let i = 0; i < n; i++) { const t = i / sr, f = lerp(b0, b1, Math.min(1, t / L * 1.6)); y += (1 - Math.exp(-TAU * f / sr)) * ((r() * 2 - 1) - y); d[i] = y * Math.exp(-t * k60) * Math.min(1, .12 + t / (.018 + L * .006)); } for (const q of res) { const p = r() * TAU, a = .035 * (L < .3 ? 6 : 1), dk = k60 * .8, qq = q * (1 + ch * .006); for (let i = 0; i < n; i++) d[i] += a * Math.sin(TAU * qq * i / sr + p) * Math.exp(-i / sr * dk); } for (let e = 1; e < 9; e++) { const at = Math.floor(e * fl * (1 + (r() - .5) * .16) * sr / 1000) + ch * 23, a = .9 * Math.pow(.72, e) * (e & 1 ? 1 : -1); for (let i = 0; i < 40 && at + i < n; i++) d[at + i] += a * Math.exp(-i / 9) * (i % 3 ? .4 : 1); } let E = 0; for (let i = 0; i < n; i++) E += d[i] * d[i]; const g = .9 * lv / Math.sqrt(E); for (let i = 0; i < n; i++) d[i] *= g; }
    const conv = c.createConvolver(); conv.normalize = false; conv.buffer = ir; const inp = c.createGain(); inp.gain.value = 0; inp.connect(conv); conv.connect(S.muff); Z[name] = { inp, on: false }; }
  S.rooms = Z; S.room = null;
}
export function roomType(R) { if (!R) return 'steel'; if (R.ac) return R.ac; const s = Math.min(R.w, R.h), a = R.w * R.h; if (R.id === 'chamber' || R.pit) return 'shaft'; if (s <= 2 && a > 5) return 'corridor'; if (/^(quarters|ruth|office|listen|refuge|archive|comms)$/.test(R.id)) return 'cabin'; if (R.ceil >= 4.4) return R.mat === 'rust' ? 'flooded' : 'hall'; if (R.mat === 'lab') return 'tiled'; return 'steel'; }
