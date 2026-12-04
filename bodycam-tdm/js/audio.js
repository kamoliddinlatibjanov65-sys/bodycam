// ---------------------------------------------------------------
// audio.js  -  fully procedural WebAudio (no sound files needed)
// ---------------------------------------------------------------
import { rand, lerp } from './utils.js';

const setPos = (n, x, y, z) => {
  if (n.positionX) { n.positionX.value = x; n.positionY.value = y; n.positionZ.value = z; }
  else n.setPosition(x, y, z);
};

// per-weapon sound character: lowpass start freq, crack gain, tail length, thump pitch, reverb send
const SHOT = {
  rifle:   { lp: 6500, g: 1.0,  dur: 0.26, f: 150, wet: 0.75 },
  pistol:  { lp: 4200, g: 0.8,  dur: 0.18, f: 200, wet: 0.7 },
  smg:     { lp: 5200, g: 0.85, dur: 0.2,  f: 180, wet: 0.7 },
  shotgun: { lp: 3600, g: 1.35, dur: 0.5,  f: 85,  wet: 0.9 },
  dmr:     { lp: 8000, g: 1.2,  dur: 0.42, f: 105, wet: 0.9 },
  ak:      { lp: 5600, g: 1.1,  dur: 0.28, f: 120, wet: 0.8 },
  lmg:     { lp: 6000, g: 1.1,  dur: 0.24, f: 110, wet: 0.8 },
  deagle:  { lp: 5400, g: 1.45, dur: 0.4,  f: 85,  wet: 0.95 },
  revolver:{ lp: 5000, g: 1.3,  dur: 0.36, f: 90,  wet: 0.9 },
};

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.voices = 0;
    this.lx = 0; this.ly = 0; this.lz = 0;
    this.hbT = 0;
  }

  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());

    this.master = c.createGain();
    this.master.gain.value = 0.85;
    this.muffle = c.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    const comp = c.createDynamicsCompressor();
    this.master.connect(this.muffle);
    this.muffle.connect(comp);
    comp.connect(c.destination);

    // 1 second of white noise, reused by every effect
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // cheap generated reverb tail
    const rl = Math.floor(c.sampleRate * 1.5);
    const imp = c.createBuffer(2, rl, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = imp.getChannelData(ch);
      for (let i = 0; i < rl; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rl, 3.2);
    }
    this.reverb = c.createConvolver();
    this.reverb.buffer = imp;
    const rg = c.createGain();
    rg.gain.value = 0.32;
    this.reverb.connect(rg);
    rg.connect(this.master);

    this._ambient();
  }

  _ambient() {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = c.createGain();
    g.gain.value = 0.05;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.11;
    const lg = c.createGain();
    lg.gain.value = 0.025;
    lfo.connect(lg);
    lg.connect(g.gain);
    s.connect(lp); lp.connect(g); g.connect(this.master);
    s.start(); lfo.start();
  }

  get ok() { return !!this.ctx; }

  setListener(p, f) {
    if (!this.ctx) return;
    this.lx = p.x; this.ly = p.y; this.lz = p.z;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z;
      l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z;
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(p.x, p.y, p.z);
      l.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }
  }

  setMuffle(v) {
    if (!this.ctx) return;
    const freq = 20000 * Math.pow(500 / 20000, Math.min(1, Math.max(0, v)));
    this.muffle.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.12);
  }

  // low-health heartbeat + muffled hearing
  // suppressed shot: dull 'pfft' + faint mechanical clack
  _suppShot(x, y, z, isPlayer) {
    if (!isPlayer && this._far(x, y, z, 45)) return;
    const c = this.ctx, t = c.currentTime;
    const bus = this._bus(isPlayer ? null : { x, y, z }, 0.15);
    const n = this._noise(0.2);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
    const g = c.createGain();
    g.gain.setValueAtTime(isPlayer ? 0.35 : 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    n.connect(lp); lp.connect(g); g.connect(bus);
    const m = this._noise(0.05);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2000; bp.Q.value = 2;
    const mg = c.createGain();
    mg.gain.setValueAtTime(0.0001, t); mg.gain.setValueAtTime(0.1, t + 0.02); mg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    m.connect(bp); bp.connect(mg); mg.connect(bus);
  }
  // blast: frag = boom, flash = bang + whine, smoke = hiss/pop
  explosion(x, y, z, kind) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const bus = this._bus({ x, y, z }, 0.7);
    const big = kind === 'frag', flash = kind === 'flash';
    const n = this._noise(1.2);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(big ? 2400 : flash ? 6000 : 1500, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + (big ? 0.9 : 0.5));
    const g = c.createGain();
    g.gain.setValueAtTime(big ? 1.4 : flash ? 1.0 : 0.35, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'smoke' ? 0.4 : big ? 1.1 : 0.45));
    n.connect(lp); lp.connect(g); g.connect(bus);
    if (kind !== 'smoke') {
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(big ? 80 : 120, t); o.frequency.exponentialRampToValueAtTime(28, t + 0.5);
      const og = c.createGain(); og.gain.setValueAtTime(1.1, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      o.connect(og); og.connect(bus); o.start(t); o.stop(t + 0.65);
    }
  }
  // short radio squelch + blip for callouts
  radio() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.16);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 1.2;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    n.connect(bp); bp.connect(g); g.connect(this.master);
    const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 1250;
    const og = c.createGain(); og.gain.setValueAtTime(0.0001, t + 0.1); og.gain.exponentialRampToValueAtTime(0.04, t + 0.11); og.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    o.connect(og); og.connect(this.master); o.start(t + 0.1); o.stop(t + 0.18);
  }
  // low-flying jet pass for airstrikes
  jet(dur = 2.4) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2200, t + dur * 0.5); bp.frequency.exponentialRampToValueAtTime(260, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + dur * 0.5); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(bp); bp.connect(g); g.connect(this.master);
    n.start(t); n.stop(t + dur + 0.1);
  }
  // looping rain bed; level 0..1
  rain(level) {
    if (!this.ctx) return;
    if (!this.rainG) {
      if (level <= 0.01) return;
      const c = this.ctx;
      this.rainSrc = c.createBufferSource(); this.rainSrc.buffer = this.noise; this.rainSrc.loop = true;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7500;
      this.rainG = c.createGain(); this.rainG.gain.value = 0;
      this.rainSrc.connect(hp); hp.connect(lp); lp.connect(this.rainG); this.rainG.connect(this.master);
      this.rainSrc.start();
    }
    this.rainG.gain.setTargetAtTime(level * 0.11, this.ctx.currentTime, 0.4);
  }
  // distant rolling thunder after `delay` seconds
  thunder(delay = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    const n = c.createBufferSource(); n.buffer = this.noise; n.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(260, t); lp.frequency.exponentialRampToValueAtTime(70, t + 3);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.9); g.gain.exponentialRampToValueAtTime(0.001, t + 3.4);
    n.connect(lp); lp.connect(g); g.connect(this.master);
    n.start(t); n.stop(t + 3.5);
  }
  // ears ringing after a blast / flashbang (sec)
  deafen(sec) {
    if (!this.ctx) return;
    this.deafT = Math.max(this.deafT || 0, sec);
    this.deafMax = Math.max(this.deafT, this.deafMax || 0);
    if (!this.ringOsc) {
      const c = this.ctx;
      this.ringOsc = c.createOscillator(); this.ringOsc.type = 'sine'; this.ringOsc.frequency.value = 5200;
      this.ringG = c.createGain(); this.ringG.gain.value = 0;
      this.ringOsc.connect(this.ringG); this.ringG.connect(this.master); this.ringOsc.start();
    }
  }
  update(dt, health, stress = 0) {
    if (!this.ctx) return;
    if (this.deafT > 0) {
      this.deafT = Math.max(0, this.deafT - dt);
      const k = this.deafT / (this.deafMax || 1);
      if (this.ringG) this.ringG.gain.value = 0.05 * Math.min(1, k * 2);
      this.setMuffle(Math.max(0.85 * Math.min(1, k * 2), 0));
      if (this.deafT === 0) this.deafMax = 0;
      return;
    }
    if (this.ringG && this.ringG.gain.value) this.ringG.gain.value = 0;
    const kHealth = health > 0 && health < 38 ? (38 - health) / 38 : 0;
    const k = Math.max(kHealth, stress * 0.9);
    this.setMuffle(Math.max(kHealth * 0.55, stress * 0.3));
    if (k > 0.05 && health > 0) {
      this.hbT -= dt;
      if (this.hbT <= 0) {
        this.hbT = lerp(1.15, 0.5, k);
        this._thump(0, 0.35 + 0.3 * k);
        this._thump(0.17, 0.22 + 0.2 * k);
      }
    }
    // ragged breathing when stressed
    if (stress > 0.25 && health > 0) {
      this.brT = (this.brT ?? 0) - dt;
      if (this.brT <= 0) {
        this.brT = lerp(2.4, 0.85, stress);
        this._breath(stress);
      }
    }
  }

  _breath(stress) {
    const c = this.ctx, t = c.currentTime;
    for (let i = 0; i < 2; i++) {            // inhale, exhale
      const st = t + i * 0.34;
      const n = this._noise(0.42);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = i ? 900 : 1500;
      bp.Q.value = 0.8;
      const g = c.createGain();
      const peak = 0.05 + 0.13 * stress;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.exponentialRampToValueAtTime(peak, st + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.32);
      n.connect(bp); bp.connect(g); g.connect(this.master);
    }
  }

  // ---------- plumbing ----------
  _far(x, y, z, max) {
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz;
    return dx * dx + dy * dy + dz * dz > max * max;
  }

  _bus(pos, wet) {
    const c = this.ctx;
    const g = c.createGain();
    let out = g;
    if (pos) {
      const p = c.createPanner();
      p.panningModel = 'equalpower';
      p.distanceModel = 'inverse';
      p.refDistance = 5;
      p.rolloffFactor = 1.15;
      p.maxDistance = 300;
      setPos(p, pos.x, pos.y, pos.z);
      g.connect(p);
      p.connect(this.master);
      out = p;
    } else {
      g.connect(this.master);
    }
    if (wet > 0) {
      const s = c.createGain();
      s.gain.value = wet;
      out.connect(s);
      s.connect(this.reverb);
    }
    return g;
  }

  _noise(dur, startOffset = Math.random() * 0.5) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    this.voices++;
    s.onended = () => { this.voices--; };
    s.start(this.ctx.currentTime, startOffset);
    s.stop(this.ctx.currentTime + dur);
    return s;
  }

  _thump(delay, vol) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.2);
  }

  // ---------- sounds ----------
  shot(type, x, y, z, isPlayer, suppressed = false) {
    if (!this.ctx || this.voices > 36) return;
    if (suppressed) return this._suppShot(x, y, z, isPlayer);
    if (!isPlayer && this._far(x, y, z, 140)) return;
    const c = this.ctx, t = c.currentTime;
    const S = SHOT[type] || SHOT.rifle;
    const bus = this._bus(isPlayer ? null : { x, y, z }, isPlayer ? S.wet * 0.75 : S.wet);

    // crack
    const n = this._noise(S.dur + 0.1);
    n.playbackRate.value = rand(0.9, 1.1);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(S.lp, t);
    lp.frequency.exponentialRampToValueAtTime(350, t + 0.16);
    const ng = c.createGain();
    ng.gain.setValueAtTime(S.g, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + S.dur);
    n.connect(lp); lp.connect(ng); ng.connect(bus);

    // body / thump
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(S.f, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    const og = c.createGain();
    og.gain.setValueAtTime(0.9, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(og); og.connect(bus);
    o.start(t); o.stop(t + 0.2);

    // mechanical click right after
    const m = this._noise(0.05);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 2;
    const mg = c.createGain();
    mg.gain.setValueAtTime(0.0001, t);
    mg.gain.setValueAtTime(0.16, t + 0.03);
    mg.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    m.connect(bp); bp.connect(mg); mg.connect(bus);
  }

  impact(x, y, z, kind) {
    if (!this.ctx || this.voices > 36 || this._far(x, y, z, 45)) return;
    const c = this.ctx, t = c.currentTime;
    const bus = this._bus({ x, y, z }, 0.15);
    const n = this._noise(0.12);
    const f = c.createBiquadFilter();
    const g = c.createGain();
    if (kind === 'flesh') {
      f.type = 'lowpass'; f.frequency.value = 600;
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    } else {
      f.type = 'bandpass'; f.frequency.value = rand(1800, 3200); f.Q.value = 1.5;
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    }
    n.connect(f); f.connect(g); g.connect(bus);
  }

  // supersonic bullet passing close to the listener
  whiz() {
    if (!this.ctx || this.voices > 40) return;
    const c = this.ctx, t = c.currentTime;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    const n = this._noise(0.25);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(4200, t);
    bp.frequency.exponentialRampToValueAtTime(1300, t + 0.18);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.45, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    n.connect(bp); bp.connect(g);
    if (pan) { pan.pan.value = rand(-0.8, 0.8); g.connect(pan); pan.connect(this.master); }
    else g.connect(this.master);
  }

  step(sprint) {
    if (!this.ctx || this.voices > 40) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.12);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = sprint ? 520 : 380;
    const g = c.createGain();
    g.gain.setValueAtTime(sprint ? 0.32 : 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    n.connect(lp); lp.connect(g); g.connect(this.master);
  }

  // Gear rattle, used for reload / dry fire / weapon swap.
  click(kind) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.12);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3;
    const g = c.createGain();
    let vol = 0.3, f = 2600, d = 0.05;
    if (kind === 'out') { f = 1500; vol = 0.4; d = 0.08; }
    if (kind === 'in') { f = 1900; vol = 0.5; d = 0.1; }
    if (kind === 'bolt') { f = 1100; vol = 0.55; d = 0.12; }
    if (kind === 'dry') { f = 3000; vol = 0.3; d = 0.04; }
    if (kind === 'miss') { f = 780; vol = 0.55; d = 0.11; }      // mag clanks off the magwell
    if (kind === 'swish') { f = 2300; vol = 0.32; d = 0.12; }     // knife slash through the air
    if (kind === 'stab') { f = 650; vol = 0.6; d = 0.1; }         // knife into flesh
    if (kind === 'light') { f = 3400; vol = 0.25; d = 0.03; }      // flashlight switch
    if (kind === 'grab') { f = 1300; vol = 0.3; d = 0.07; }      // fingers on the pouch / mag
    bp.frequency.value = f;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + d);
    n.connect(bp); bp.connect(g); g.connect(this.master);
  }

  hitTick(head) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator();
    o.type = 'square';
    o.frequency.value = head ? 1900 : 1250;
    const g = c.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.08);
  }

  hurt() {
    if (!this.ctx) return;
    this._thump(0, 0.8);
    const c = this.ctx, t = c.currentTime;
    const n = this._noise(0.2);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    const g = c.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(lp); lp.connect(g); g.connect(this.master);
  }

  // Bodycam "recording started" double beep
  // short end-of-match sting: rising major triad for a win, falling minor for a loss
  jingle(win) {
    if (!this.ctx) return;
    const c = this.ctx, notes = win ? [523, 659, 784, 1047] : [392, 349, 311, 262];
    notes.forEach((f, i) => {
      const t = c.currentTime + i * 0.17;
      const o = c.createOscillator();
      o.type = win ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (i === notes.length - 1 ? 0.9 : 0.22));
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 1);
    });
  }

  medal() {
    if (!this.ctx) return;
    const c = this.ctx;
    [880, 1320].forEach((f, i) => {
      const t = c.currentTime + i * 0.09;
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.4);
    });
  }

  beep() {
    if (!this.ctx) return;
    const c = this.ctx;
    for (let i = 0; i < 2; i++) {
      const t = c.currentTime + i * 0.2;
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = 1000;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.14);
    }
  }
}
