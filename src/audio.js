// All sound effects, ambience and score are synthesised at load. Voices are pre-rendered clips.
import { clamp, lerp, rand, pick, rng } from './util.js';
import { buildFoley, buildRooms } from './foley.js';
import VOICE from '../voice/pack.json';
export const LINES = VOICE.lines;

const TAU = Math.PI * 2;
export const TUNE = [784, 659.3, 880, 587.3], FIFTH = 1046.5, PADS = [587.3, 659.3, 784, 880, 1046.5];
const lpf = sr => { let y = 0; return (x, f) => y += (1 - Math.exp(-TAU * f / sr)) * (x - y); };
const bpf = sr => { let l = 0, b = 0; return (x, f, q) => { const g = 2 * Math.sin(Math.PI * Math.min(f, sr / 6) / sr); const h = x - l - b / q; b += g * h; l += g * b; return b; }; };

export class Sound {
  constructor() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); const c = this.ctx, g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    this.comp = c.createDynamicsCompressor(); Object.assign(this.comp.threshold, { value: -10 }); this.comp.knee.value = 8; this.comp.ratio.value = 6; this.comp.attack.value = .004; this.comp.release.value = .22;
    this.out = g(.7, c.destination); this.comp.connect(this.out); this.master = g(.9, this.comp);
    this.world = g(1, this.master); // everything diegetic; can be ducked or muffled
    this.muff = c.createBiquadFilter(); this.muff.type = 'lowpass'; this.muff.frequency.value = 20000; this.muff.connect(this.world);
    this.sfx = g(1, this.muff); this.amb = g(.8, this.muff); this.music = g(.8, this.master); this.voice = g(.9, this.master); this.ui = g(.7, this.master);
    this.revIn = c.createGain();
    this.B = {}; this.V = {}; this.tracked = new Set(); this.occ = null; this.fear = 0; this.loops = {};
    this.lis = { x: 0, y: 1.6, z: 0 };
  }
  buf(name, dur, fn, vol = 1) { // peak-normalised synthesis
    const sr = this.ctx.sampleRate, n = Math.floor(dur * sr), b = this.ctx.createBuffer(1, n, sr), d = b.getChannelData(0); let pk = 0; const f = fn(sr, dur);
    for (let i = 0; i < n; i++) { const v = f(i / sr, i); d[i] = v; const a = Math.abs(v); if (a > pk) pk = a; } const k = pk ? vol / pk : 0; for (let i = 0; i < n; i++) d[i] *= k;
    (this.B[name] ||= []).push(b); return b;
  }
  loopify(name) { // crossfade the tail into the head
    for (const b of this.B[name]) { const d = b.getChannelData(0), n = d.length, k = Math.floor(n * .15); for (let i = 0; i < k; i++) { const t = i / k; d[i] = d[i] * Math.sqrt(t) + d[n - k + i] * Math.sqrt(1 - t); } b._end = (n - k) / b.sampleRate; }
  }
  *generate() {
    const R = Math.random, N = () => R() * 2 - 1, B = this.buf.bind(this);
    const modes = (fs, ds) => { const p = fs.map(() => R() * TAU); return t => { let s = 0; for (let i = 0; i < fs.length; i++) s += Math.sin(TAU * fs[i] * t + p[i]) * Math.exp(-t * ds[i]) / (1 + i * .5); return s; }; };
    buildRooms(this); this.setRoom('cabin'); yield; yield* buildFoley(this);
    for (let k = 0; k < 5; k++) {
      B('mstep', .6, sr => { const f = lpf(sr), a = bpf(sr), m = modes([46 + R() * 8, 71 + R() * 8], [11, 14]); return t => m(t) * 1.1 + f(N(), 700) * Math.exp(-t * 24) * 1.4 + a(N(), 1500 - t * 1600, 2.5) * Math.exp(-t * 13) * .5 * (t > .03 ? 1 : 0); }, .9);
      B('drip', .5, sr => { const f0 = 900 + R() * 900; return t => Math.sin(TAU * (f0 * t + 500 * t * t)) * Math.exp(-t * 22) + (t > .06 ? Math.sin(TAU * (f0 * 1.6 * t)) * Math.exp(-(t - .06) * 40) * .3 : 0); }, .5);
      B('groan', 4.5, sr => { const f = bpf(sr), h = bpf(sr), p = 48 + R() * 40, d = R() * 30 - 15; let ph = 0; return (t) => { ph += (p + d * t + Math.sin(t * 2.1) * 6 + (R() - .5) * 8) / sr; const saw = (ph % 1) * 2 - 1; const e = Math.sin(Math.PI * Math.min(1, t / 4.4)); return (f(saw, 190 + 90 * Math.sin(t * 1.3), 5) + h(saw, 520 + 120 * Math.sin(t), 8) * .4) * e * e; }; }, .7);
      B('clank', 2.2, sr => { const m = modes([118 + R() * 60, 271 + R() * 80, 423 + R() * 90, 907 + R() * 200, 1530 + R() * 300], [2.6, 3.2, 4, 7, 10]), f = lpf(sr); return t => m(t) + f(N(), 3000) * Math.exp(-t * 80) * 1.2; }, .8);
      B('click', .05, sr => { const f = bpf(sr), q = 1500 + R() * 1200; return t => f(t < .0012 ? N() * 6 : 0, q, 9) + f(0, q, 9) * .5; }, .9);
      B('knock', .5, sr => { const m = modes([78 + R() * 6, 164, 243, 610], [15, 18, 22, 45]), f = lpf(sr); return t => m(t) + f(N(), 1200) * Math.exp(-t * 90) * .8; }, .95); yield;
    }
    B('doorslam', 2.4, sr => { const m = modes([52, 97, 163, 287, 540], [3, 3.6, 4.4, 6, 11]), g = lpf(sr); return t => m(t) * 1.3 + g(N(), 2400) * Math.exp(-t * 26) * 1.6; }, 1);
    B('bash', 1.2, sr => { const m = modes([58, 121, 203, 361, 770], [6, 7, 9, 12, 18]), g = lpf(sr); return t => m(t) + g(N(), 3200) * Math.exp(-t * 30) * 1.7; }, 1);
    B('breaker', 1.6, sr => { const m = modes([61, 122, 188, 440, 905], [6, 7, 9, 14, 24]), f = lpf(sr), z = bpf(sr); return t => m(t) * 1.4 + f(N(), 4500) * Math.exp(-t * 60) * 2 + z(Math.sign(Math.sin(TAU * 100 * t)), 1400, 3) * Math.exp(-t * 3.5) * .35; }, 1);
    B('beep', .16, () => t => Math.sin(TAU * 1180 * t) * Math.min(1, t * 200) * Math.min(1, (.16 - t) * 60), .25);
    B('squelch', .22, sr => { const f = bpf(sr); return t => f(N(), 1700, .8) * Math.exp(-t * 11); }, .32);
    B('deny', .5, sr => { return t => Math.sign(Math.sin(TAU * 146 * t)) * (t < .18 || (t > .24 && t < .46) ? 1 : 0); }, .25);
    B('accept', .7, () => t => (Math.sin(TAU * (t < .14 ? 660 : t < .28 ? 880 : 1174) * t)) * Math.exp(-Math.max(0, t - .28) * 8), .3); yield;
    B('breathin', .9, sr => { const f = bpf(sr), g = bpf(sr); return t => (f(N(), 900 + 700 * t, 1.2) + g(N(), 2600, 2) * .4) * Math.sin(Math.PI * t / .9) ** 1.4; }, .25);
    B('breathout', 1.1, sr => { const f = bpf(sr), g = lpf(sr); return t => (f(N(), 1100 - 500 * t, 1.1) + g(N(), 350) * .7) * Math.sin(Math.PI * Math.min(1, t / 1.1)) ** 1.2 * Math.exp(-t); }, .25);
    B('gasp', 1.0, sr => { const f = bpf(sr), g = bpf(sr); return t => (f(N(), 1300 + 900 * t, 1.6) + g(N(), 3100, 2) * .5) * Math.min(1, t * 14) * Math.exp(-t * 2.6); }, .6);
    B('heart', .7, () => t => Math.sin(TAU * (52 - 14 * t) * t) * Math.exp(-t * 13) * 1.2 + (t > .23 ? Math.sin(TAU * (45 - 10 * (t - .23)) * (t - .23)) * Math.exp(-(t - .23) * 15) * .8 : 0), 1);
    B('ping', 2.6, sr => t => (Math.sin(TAU * 1480 * t) + .4 * Math.sin(TAU * 1487 * t) + .25 * Math.sin(TAU * 2960 * t) * Math.exp(-t * 6)) * Math.exp(-t * 2.4) * Math.min(1, t * 400), .55);
    // creature
    const formant = (sr, fs) => { const b = fs.map(() => bpf(sr)); return (x, k, q) => { let s = 0; for (let i = 0; i < fs.length; i++) s += b[i](x, fs[i] * k, q) / (1 + i * .4); return s; }; };
    B('growl', 5, sr => { const F = formant(sr, [240, 610, 1150, 2300]), l = lpf(sr); let ph = 0; return t => { const pit = 31 + 7 * Math.sin(t * .9) + 3 * Math.sin(t * 5.3); ph += pit * (1 + N() * .14) / sr; const pulse = Math.pow(1 - (ph % 1), 9); return F(pulse + N() * .05 * pulse, 1 + .12 * Math.sin(t * 2.1), 5) + l(N(), 160) * .3; }; }, .8); this.loopify('growl');
    B('mbreath', 4.4, sr => { const F = formant(sr, [420, 980, 1900]), g = bpf(sr); return t => { const c = t % 2.2, i = c < .9 ? Math.sin(Math.PI * c / .9) : 0, o = c > 1 ? Math.sin(Math.PI * Math.min(1, (c - 1) / 1.2)) : 0; const rat = .55 + .45 * Math.sign(Math.sin(TAU * (22 + 8 * Math.sin(t * 3)) * t)); return F(N(), 1.25, 3) * i * .6 + F(N() * rat, .85, 4) * o + g(N(), 3300, 2) * i * .2; }; }, .7);
    for (let k = 0; k < 3; k++) {
      B('scream', 2.3, sr => { const F = formant(sr, [720 + k * 60, 1480, 2650, 3900]), l = lpf(sr); let p1 = 0, p2 = 0; return t => { const e = Math.min(1, t * 26) * Math.exp(-Math.max(0, t - 1.1) * 3), pit = 340 + 420 * Math.sin(Math.min(1, t * 1.7) * 2.2) + 60 * Math.sin(t * 57) + N() * 70; p1 += pit / sr; p2 += pit * 1.417 / sr; const s = ((p1 % 1) * 2 - 1) + ((p2 % 1) * 2 - 1) * .8 + N() * 1.1; const am = .5 + .5 * Math.sin(TAU * (43 + 20 * t) * t); return Math.tanh((F(s, 1 + .15 * Math.sin(t * 9), 3) * am * 1.5 + l(s, 220) * .8) * 2.2) * e; }; }, 1);
      B('chitter', 1.5, sr => { const f = bpf(sr), h = bpf(sr), at = []; let q = 0, g = .16; while (q < 1.35) { at.push(q); q += g; g = Math.max(.017, g * (.80 + R() * .08)); } let j = 0, imp = 0; return t => { imp = 0; if (j < at.length && t >= at[j]) { j++; imp = 10; } const fr = 1700 + 500 * Math.sin(t * 4 + k); return f(imp, fr, 12) + h(imp, fr * 1.9, 14) * .7; }; }, .8); yield;
    }
    B('caught', 2.2, sr => { const F = formant(sr, [500, 900, 1700]), l = lpf(sr), c = bpf(sr); return t => { const sn = [.12, .31, .38, .74, 1.02].reduce((a, q) => a + (t > q ? Math.exp(-(t - q) * 55) : 0), 0); return c(N(), 1700, 1) * sn * 3 + l(N(), 300) * Math.exp(-t * 2) * 2 + F(N(), .7, 3) * Math.exp(-t * 1.6) * (.5 + .5 * Math.sin(TAU * 27 * t)); }; }, 1);
    B('jingle', .5, sr => { const a = [0, .07, .16, .2].map(q => [q + R() * .03, 4200 + R() * 2600]); return t => a.reduce((s, [q, f]) => s + (t > q ? Math.sin(TAU * f * (t - q)) * Math.exp(-(t - q) * 38) : 0), 0); }, .35);
    B('thump', 1.8, sr => { const l = lpf(sr), m = modes([34, 49, 83], [3, 3.5, 6]); return t => m(t) * 1.4 + l(N(), 240) * Math.exp(-t * 7) * 3; }, 1);
    B('sting', 5, sr => { const fs = [55, 58.3, 82.4, 233.1, 246.9, 261.6, 277.2, 369.9, 392], ph = fs.map(() => R()), l = lpf(sr); return t => { let s = 0; for (let i = 0; i < fs.length; i++) { ph[i] += fs[i] * (1 + .006 * Math.sin(t * 5 + i)) / sr; s += ((ph[i] % 1) * 2 - 1) * (i < 3 ? 1.4 : .8); } return l(s, 300 + 4200 * Math.exp(-t * 2.2)) * Math.min(1, t * 60) * Math.exp(-t * .9); }; }, .9);
    B('swell', 4, sr => { const fs = [110, 116.5, 233, 246.9, 311, 329.6, 466], ph = fs.map(() => R()), l = lpf(sr); return t => { let s = 0; for (let i = 0; i < fs.length; i++) { ph[i] += fs[i] * (1 + .02 * (t / 4) + .005 * Math.sin(t * 7 + i)) / sr; s += (ph[i] % 1) * 2 - 1; } return l(s, 200 + 3000 * (t / 4) ** 3) * (t / 4) ** 2.2 * Math.min(1, (4 - t) * 25); }; }, .8); yield;
    // loops
    B('rumble', 8, sr => { const a = lpf(sr), b = lpf(sr), c = bpf(sr); return t => a(b(N(), 90), 120) * 3 + c(N(), 210 + 40 * Math.sin(t * .8), 3) * .10; }, .7); this.loopify('rumble');
    B('hum', 4, sr => { const l = lpf(sr); return t => Math.sin(TAU * 50 * t) + .5 * Math.sin(TAU * 100 * t) + .3 * Math.sin(TAU * 150 * t + 1) + .12 * Math.sin(TAU * 300 * t) + l(N(), 900) * .15; }, .5); this.loopify('hum');
    B('buzz', 2, sr => { const f = bpf(sr); return t => f(Math.sign(Math.sin(TAU * 100 * t)) * (.7 + .3 * R()), 2100, 2); }, .3); this.loopify('buzz');
    B('waterloop', 7, sr => { const a = bpf(sr), b = bpf(sr), l = lpf(sr); return t => a(N(), 420 + 190 * Math.sin(t * 1.9) + 80 * Math.sin(t * 5.3), 2) * (.6 + .4 * Math.sin(t * 1.1)) + b(N(), 1100 + 400 * Math.sin(t * 2.7), 3) * .3 * Math.max(0, Math.sin(t * 1.7)) + l(N(), 140); }, .5); this.loopify('waterloop');
    B('pump', 2, sr => { const l = lpf(sr), m = lpf(sr); return t => { const c = (t * 2) % 1; return l(N(), 300) * (.3 + Math.exp(-c * 7) * 1.5) + Math.sin(TAU * 47 * t) * .4 + m(N(), 1600) * Math.exp(-c * 20) * .3; }; }, .6); this.loopify('pump');
    B('liftloop', 4, sr => { const f = bpf(sr), l = lpf(sr); let ph = 0; return t => { ph += (72 + 3 * Math.sin(t * 3)) / sr; return f((ph % 1) * 2 - 1, 380, 2) + l(N(), 420) * .7 + (((t * 3.1) % 1) < .02 ? N() * .5 : 0); }; }, .7); this.loopify('liftloop');
    B('siren', 3, sr => { const f = bpf(sr); let ph = 0; return t => { const c = t % 1.5; ph += (c < .75 ? 392 : 311) / sr; return f(Math.sign(Math.sin(TAU * ph)), 900, 1.2); }; }, .5); this.loopify('siren');
    B('hiss', 3, sr => { const f = bpf(sr); return t => f(N(), 3800, .6) + (R() < .0004 ? N() * 6 : 0); }, .3); this.loopify('hiss');
    B('static', 3, sr => { const f = bpf(sr), g = lpf(sr); return t => f(N(), 1500, .5) * (.7 + .3 * g(N(), 8) * 9) + (R() < .001 ? N() * 3 : 0); }, .4); this.loopify('static');
    B('steam', 3, sr => { const f = bpf(sr); return t => f(N(), 4200, .7); }, .5); this.loopify('steam');
    B('choir', 9, sr => { const vs = [98, 103.8, 146.8, 155.6, 196, 207.6], F = vs.map(() => formant(sr, [500, 1000, 2500])), ph = vs.map(() => R()); return t => { let s = 0; for (let i = 0; i < vs.length; i++) { ph[i] += vs[i] * (1 + .008 * Math.sin(t * (4 + i * .3) + i)) / sr; s += F[i](Math.pow(1 - ph[i] % 1, 3) + N() * .15, 1 + .15 * Math.sin(t * .4 + i), 6); } return s; }; }, .6); this.loopify('choir');
    B('horn', 1.5, sr => { const l = lpf(sr); const ph = [0, 0, 0]; return t => { let s = 0; [438, 554, 659].forEach((f, i) => { ph[i] += f * (1 + .01 * Math.sin(t * 40 + i)) / sr; s += (ph[i] % 1) * 2 - 1; }); return Math.tanh(l(s, 5200) * 2) * Math.min(1, t * 60) * Math.min(1, (1.5 - t) * 5); }; }, 1);
    B('burst', 2.5, sr => { const f = bpf(sr), l = lpf(sr); return t => (f(N(), 700 + 2500 * Math.exp(-t * 4), .8) + l(N(), 200) * 3) * Math.min(1, t * 80) * Math.exp(-t * 1.5); }, 1);
    yield;
  }
  async loadVoices(cb) {
    const ids = Object.keys(LINES); let n = 0;
    await Promise.all(ids.map(async id => { const s = atob(VOICE.data[id]), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); try { this.V[id] = await this.ctx.decodeAudioData(a.buffer); } catch (e) { console.warn('voice', id, e); } cb?.(++n / ids.length); }));
  }
  resume() { if (this.ctx.state !== 'running') return this.ctx.resume(); }
  setListener(p, f) { const l = this.ctx.listener, t = this.ctx.currentTime; this.lis = { x: p.x, y: p.y, z: p.z }; if (l.positionX) { l.positionX.setTargetAtTime(p.x, t, .02); l.positionY.setTargetAtTime(p.y, t, .02); l.positionZ.setTargetAtTime(p.z, t, .02); l.forwardX.setTargetAtTime(f.x, t, .02); l.forwardY.setTargetAtTime(f.y, t, .02); l.forwardZ.setTargetAtTime(f.z, t, .02); } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); } }
  pan(pos, o = {}) { const p = this.ctx.createPanner(); p.panningModel = o.hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = o.ref ?? 2; p.rolloffFactor = o.roll ?? 1.3; p.maxDistance = 90; p.positionX.value = pos.x; p.positionY.value = pos.y ?? 1; p.positionZ.value = pos.z; return p; }
  // returns a handle {src, gain, stop(), move(pos), vol(v)}
  play(name, o = {}) {
    const b = typeof name === 'string' ? this.take(name) : name; if (!b) return null; const c = this.ctx, src = c.createBufferSource(); src.buffer = b; src.playbackRate.value = (o.rate ?? 1) * (o.vary === 0 ? 1 : 1 + rand(-1, 1) * (o.vary ?? .05));
    if (o.loop) { src.loop = true; if (b._end) src.loopEnd = b._end; } const g = c.createGain(); g.gain.value = o.fade ? 0 : (o.vol ?? 1); if (o.fade) g.gain.linearRampToValueAtTime(o.vol ?? 1, c.currentTime + o.fade); let n = src, h = { src, gain: g, alive: true };
    if (o.pos) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 18000; h.filt = f; h.panner = this.pan(o.pos, o); h.pos = { x: o.pos.x, y: o.pos.y ?? 1, z: o.pos.z }; src.connect(f); f.connect(g); g.connect(h.panner); h.panner.connect(this[o.bus || 'sfx']); this.occlude(h, true); this.tracked.add(h); n = h.panner; } else { src.connect(g); n = g; if (o.pan) { const sp = c.createStereoPanner(); sp.pan.value = o.pan; g.connect(sp); n = sp; } n.connect(this[o.bus || 'sfx']); }
    if (o.rev !== 0) { const r = c.createGain(); r.gain.value = o.rev ?? .25; n.connect(r); r.connect(this.revIn); }
    src.onended = () => { h.alive = false; this.tracked.delete(h); n.disconnect(); }; src.start(c.currentTime + (o.delay || 0));
    h.stop = (fade = .1) => { if (!h.alive) return; g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, fade / 3); try { src.stop(c.currentTime + fade + .05); } catch { } };
    h.vol = (v, k = .15) => g.gain.setTargetAtTime(v, c.currentTime, k); h.rate = (v, k = .2) => src.playbackRate.setTargetAtTime(v, c.currentTime, k);
    h.move = p => { h.pos.x = p.x; h.pos.y = p.y ?? 1; h.pos.z = p.z; const t = c.currentTime; h.panner.positionX.setTargetAtTime(p.x, t, .04); h.panner.positionY.setTargetAtTime(p.y ?? 1, t, .04); h.panner.positionZ.setTargetAtTime(p.z, t, .04); };
    h.dur = b.duration / src.playbackRate.value; return h;
  }
  take(name) { const a = this.B[name]; if (!a) return null; if (a.length < 2) return a[0]; let i; do i = Math.floor(Math.random() * a.length); while (i === a._l); a._l = i; return a[i]; } // never the same take twice running
  setRoom(name) { if (this.room === name || !this.rooms[name]) return; const t = this.ctx.currentTime, was = this.room; this.room = name; for (const [k, z] of Object.entries(this.rooms)) { const on = k === name; if (on && !z.on) { this.revIn.connect(z.inp); z.on = true; } if (on || z.on) { z.inp.gain.cancelScheduledValues(t); z.inp.gain.setTargetAtTime(on ? 1 : 0, t, was ? .14 : .001); } if (!on && z.on) { clearTimeout(z.off); z.off = setTimeout(() => { if (this.room !== k && z.on) { this.revIn.disconnect(z.inp); z.on = false; } }, 1200); } } }
  occlude(h, now) { if (!this.occ || !h.filt) return; const o = this.occ(h.pos, this.lis), f = lerp(17000, 420, o); if (now) h.filt.frequency.value = f; else h.filt.frequency.setTargetAtTime(f, this.ctx.currentTime, .12); }
  tick(dt) { this._o = (this._o || 0) - dt; if (this._o < 0) { this._o = .12; for (const h of this.tracked) this.occlude(h); } }
  dist(k) { if (this['_c' + k]) return this['_c' + k]; const a = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; a[i] = Math.tanh(x * k) / Math.tanh(k); } return this['_c' + k] = a; }
  // mode: radio | wire (the thing on the radio) | tape | mimic | intercom | self
  speak(id, mode = 'radio', o = {}) {
    const b = this.V[id], c = this.ctx, dur0 = b ? b.duration : 1 + LINES[id][1].length * .06; const rate = o.rate ?? ({ wire: .972, mimic: rand(.9, .97), self: 1 }[mode] ?? 1), dur = dur0 / rate; if (!b) return { dur, stop() { } };
    const src = c.createBufferSource(); src.buffer = b; src.playbackRate.value = rate; const out = c.createGain(), t = c.currentTime + (mode === 'radio' ? .16 : .02); out.gain.value = o.vol ?? 1; let n = src; const F = (type, f, q = .7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; n.connect(x); n = x; return x; }, D = k => { const w = c.createWaveShaper(); w.curve = this.dist(k); n.connect(w); n = w; };
    const beds = []; let rv = 0;
    if (mode === 'radio') { F('highpass', 420); F('lowpass', 2900); F('peaking', 1500).gain.value = 7; D(3); beds.push(this.play('static', { bus: 'voice', vol: .06, loop: true, rev: 0 })); this.play('squelch', { bus: 'voice', vol: .6, rev: 0 }); this.play('squelch', { bus: 'voice', vol: .5, rev: 0, delay: dur + .18, rate: .8 }); }
    if (mode === 'wire') { F('highpass', 420); F('lowpass', 2300); F('peaking', 1200).gain.value = 7; D(3.5); rv = .10; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = .7; lg.gain.value = .012; l.connect(lg); lg.connect(src.playbackRate); l.start(t); l.stop(t + dur + 1); beds.push(this.play('static', { bus: 'voice', vol: .035, loop: true, rev: 0, rate: .6 })); }
    if (mode === 'tape') { F('highpass', 140); F('lowpass', 4600); D(1.6); rv = .05; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 1.1; lg.gain.value = .006; l.connect(lg); lg.connect(src.playbackRate); l.start(t); l.stop(t + dur + 1); }
    if (mode === 'intercom') { F('highpass', 520); F('lowpass', 2500); F('peaking', 1100, 2).gain.value = 8; D(4); rv = .4; }
    if (mode === 'mimic') { F('lowpass', 2600); F('peaking', 700, 1).gain.value = 5; rv = .8; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = rand(2, 5); lg.gain.value = .022; l.connect(lg); lg.connect(src.playbackRate); l.start(t); l.stop(t + dur + 1); const s2 = c.createBufferSource(), g2 = c.createGain(); s2.buffer = b; s2.playbackRate.value = rate * .5; g2.gain.value = .35; s2.connect(g2); g2.connect(n); s2.start(t + .03); s2.stop(t + dur + .4); }
    if (mode === 'self') { F('lowpass', 3800); F('highpass', 120); rv = .06; }
    n.connect(out); let end = out, h = { alive: true, pos: null };
    if (o.pos) { const f = c.createBiquadFilter(); f.type = 'lowpass'; out.connect(f); h.filt = f; h.panner = this.pan(o.pos, { hrtf: true, ref: o.ref ?? 4, roll: o.roll ?? .9 }); f.connect(h.panner); h.pos = { x: o.pos.x, y: o.pos.y ?? 1.6, z: o.pos.z }; h.panner.connect(this.sfx); end = h.panner; this.occlude(h, true); this.tracked.add(h); } else out.connect(this.voice);
    if (rv) { const r = c.createGain(); r.gain.value = rv; end.connect(r); r.connect(this.revIn); }
    src.start(t); h.dur = dur + (t - c.currentTime); src.onended = () => { beds.forEach(b => b?.stop(.15)); this.tracked.delete(h); setTimeout(() => end.disconnect(), 3000); };
    h.stop = () => { out.gain.setTargetAtTime(0, c.currentTime, .03); try { src.stop(c.currentTime + .15); } catch { } beds.forEach(b => b?.stop(.1)); }; return h;
  }
  note(f, o = {}) { // whistled note
    const c = this.ctx, t = c.currentTime + (o.delay || 0), d = o.dur ?? .42, os = c.createOscillator(), g = c.createGain(), v = c.createOscillator(), vg = c.createGain(); const k = o.flat || 0; os.type = o.type || 'sine'; os.frequency.setValueAtTime(f * (.93 - k), t); os.frequency.exponentialRampToValueAtTime(f * (1 - k), t + .06); v.frequency.value = 5.5; vg.gain.value = f * .009; v.connect(vg); vg.connect(os.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(o.vol ?? .2, t + .05); g.gain.setValueAtTime(o.vol ?? .2, t + d - .1); g.gain.linearRampToValueAtTime(0, t + d); os.connect(g); let n = g; if (o.pos) { const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = this.occ ? lerp(9000, 900, this.occ(o.pos, this.lis)) : 9000; n.connect(f2); const p = this.pan(o.pos, { hrtf: true, ref: 4, roll: .8 }); f2.connect(p); n = p; } n.connect(this[o.bus || 'sfx']); const r = c.createGain(); r.gain.value = o.rev ?? .8; n.connect(r); r.connect(this.revIn);
    os.start(t); v.start(t); os.stop(t + d + .05); v.stop(t + d + .05); os.onended = () => setTimeout(() => n.disconnect(), 3500);
  }
  whistle(pos, fifth = true, o = {}) { TUNE.forEach((f, i) => this.note(f, { pos, delay: i * .5, dur: .46, flat: rand(0, .012), ...o })); if (fifth) this.note(FIFTH, { pos, delay: 2.15, dur: 1.1, flat: .02, ...o }); }
  // ---- continuous layers -------------------------------------------------
  bed(name, vol, o = {}) { let l = this.loops[name]; if (!l && vol > 0) l = this.loops[name] = this.play(o.buf || name, { loop: true, vol: 0, bus: o.bus || 'amb', rev: o.rev ?? .05, vary: 0, rate: o.rate ?? 1 }); if (l) l.vol(vol, o.k ?? .6); }
  clearBeds() { for (const k in this.loops) this.loops[k].stop(.8); this.loops = {}; }
  score(dt, tension, chase) { // tension 0..1
    if (!this.sc) { const c = this.ctx, bus = c.createGain(); bus.connect(this.music); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200; f.Q.value = 3; const lg = c.createGain(); lg.gain.value = 0; f.connect(lg); lg.connect(bus); for (const q of [41.2, 41.5, 61.7, 82.1, 87.3]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; const g = c.createGain(); g.gain.value = .16; o.connect(g); g.connect(f); o.start(); }
      const hf = c.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 1600; hf.Q.value = .8; const hg = c.createGain(); hg.gain.value = 0; hf.connect(hg); hg.connect(bus); const tr = c.createGain(); tr.gain.value = .6; const lfo = c.createOscillator(), la = c.createGain(); lfo.frequency.value = 9; la.gain.value = .4; lfo.connect(la); la.connect(tr.gain); lfo.start(); tr.connect(hf); this.strs = [622, 659, 698, 740, 932, 988].map(q => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = q; o.detune.value = rand(-20, 20); const g = c.createGain(); g.gain.value = .07; o.connect(g); g.connect(tr); o.start(); return o; }); const r = c.createGain(); r.gain.value = .35; hg.connect(r); r.connect(this.revIn); this.sc = { f, lg, hf, hg, t: 0, beat: 0 }; }
    const s = this.sc, T = this.ctx.currentTime; s.t += dt; s.lv = lerp(s.lv ?? 0, tension, 1 - Math.exp(-dt * (tension > (s.lv ?? 0) ? 1.8 : .45))); s.ch = lerp(s.ch ?? 0, chase, 1 - Math.exp(-dt * (chase > (s.ch ?? 0) ? 5 : .7)));
    s.lg.gain.setTargetAtTime(.05 + .34 * s.lv, T, .1); s.f.frequency.setTargetAtTime(110 + 420 * s.lv + 60 * Math.sin(s.t * .4) + 700 * s.ch, T, .1); s.hg.gain.setTargetAtTime(.02 * Math.max(0, s.lv - .45) * 2 + .16 * s.ch, T, .1); s.hf.frequency.setTargetAtTime(1300 + 500 * s.ch + 200 * Math.sin(s.t * .7), T, .1);
    if (s.ch > .25 && (s.beat -= dt) < 0) { s.n = (s.n || 0) + 1; s.beat = [.36, .36, .18, .54][s.n % 4]; this.play('thump', { bus: 'music', vol: .5 * s.ch, rate: s.n % 4 === 2 ? 1.5 : 1.15, rev: .1 }); }
  }
}
