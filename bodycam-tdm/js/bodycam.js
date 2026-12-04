// ---------------------------------------------------------------
// bodycam.js  -  post-process pass that makes the game look like bodycam footage
// scene -> render target (HDR) -> fullscreen shader -> screen
// ---------------------------------------------------------------
import * as THREE from 'three';
import { CFG } from './config.js';

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uTime, uFish, uChroma, uGrain, uVig, uSat, uCon, uScan, uPix;
uniform float uHurt, uExposure, uFlash, uStress, uGlitch, uRain, uTear, uNV, uTherm;
uniform vec4 uHeat[10];
uniform float uHeatW[10];
uniform float uHeatE[10];
uniform float uHeatK[10];
uniform float uThermR;
uniform vec3 uSun;
varying vec2 vUv;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// rain drops on the lens: refracting blobs that come and go
void drops(vec2 uv, float sc, float seed, out vec2 off, out float m) {
  vec2 g = uv * vec2(8.0, 4.5) * sc;
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash(id + seed);
  float life = fract(uTime * 0.06 + h);
  float vis = smoothstep(0.0, 0.12, life) * smoothstep(1.0, 0.55, life) * step(h, uRain * 0.6);
  vec2 cen = vec2(hash(id + 3.1) - 0.5, hash(id + 7.7) - 0.5) * 0.45;
  vec2 q = (f - cen) * vec2(1.0, 0.8);
  m = smoothstep(0.2, 0.06, length(q)) * vis;
  off = q * m;
}

void main() {
  vec2 uv = vUv;
  if (uTear > 0.0) {                      // dropped frame: the encoder tears the image
    float tk = floor(uTime * 30.0);
    float row = floor(uv.y * 48.0);
    if (hash(vec2(row, tk)) > 1.0 - 0.45 * uTear) uv.x += (hash(vec2(tk, row)) - 0.5) * 0.08 * uTear;
  }
  float dropM = 0.0;
  if (uRain > 0.0) {
    vec2 o1, o2; float m1, m2;
    drops(uv, 1.0, 0.0, o1, m1);
    drops(uv, 1.9, 17.0, o2, m2);
    uv += (o1 * 0.1 + o2 * 0.06) * 1.0;
    dropM = max(m1, m2);
  }
  if (uGlitch > 0.0) {                    // dying: the feed tears and drops out
    float band = floor(uv.y * 28.0);
    float tick = floor(uTime * 14.0);
    if (hash(vec2(band, tick)) > 1.0 - 0.38 * uGlitch) uv.x += (hash(vec2(tick, band)) - 0.5) * 0.14 * uGlitch;
    uv.y += (hash(vec2(tick, 3.0)) - 0.5) * 0.012 * uGlitch * step(0.8, hash(vec2(tick, 7.0)));
  }
  if (uPix > 0.0) {                       // cheap "video compression" blockiness
    vec2 g = uRes / (1.0 + uPix * 3.0);
    uv = floor(uv * g) / g + 0.5 / g;
  }
  vec2 c = uv - 0.5;
  float r2 = dot(c, c);

  // wide-angle lens: barrel distortion, slightly zoomed so edges stay filled
  vec2 d = c * (1.0 + uFish * r2 * 2.0) * 0.9;

  // chromatic aberration grows toward the edges (and when hurt)
  vec2 off = d * uChroma * (1.0 + r2 * 8.0) * (1.0 + uHurt * 3.0 + uStress * 1.5 + uGlitch * 6.0) * 6.0;
  vec3 col;
  col.r = texture2D(tDiffuse, 0.5 + d + off).r;
  col.g = texture2D(tDiffuse, 0.5 + d).g;
  col.b = texture2D(tDiffuse, 0.5 + d - off).b;

  col *= uExposure;
  col *= 1.0 - dropM * 0.12;
  if (uSun.z > 0.0) {                     // sun lens flare: glow, anamorphic streak and ghosts
    vec2 asp = vec2(uRes.x / uRes.y, 1.0);
    vec2 sv = (vUv - uSun.xy) * asp;
    float L = length(sv);
    vec3 fl = vec3(1.0, 0.85, 0.6) * 0.22 / (0.05 + L * L * 26.0);
    fl += vec3(0.6, 0.75, 1.0) * exp(-abs(sv.y) * 70.0) * exp(-abs(sv.x) * 2.2) * 0.35;
    for (int i = 0; i < 3; i++) {
      float t = i == 0 ? 0.45 : (i == 1 ? -0.35 : 0.9);
      vec2 gp = mix(vec2(0.5), uSun.xy, -t);
      float gd = length((vUv - gp) * asp);
      float ring = smoothstep(0.11 - float(i) * 0.02, 0.0, gd);
      fl += vec3(0.25 + 0.2 * float(i), 0.5, 0.9 - 0.25 * float(i)) * ring * 0.08;
    }
    col += fl * uSun.z;
  }
  col += uFlash * 0.05;
  col = aces(col);
  col = pow(col, vec3(1.0 / 2.2));        // linear -> sRGB

  col = (col - 0.5) * uCon + 0.5;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, uSat * (1.0 - uHurt * 0.55) * (1.0 - uStress * 0.3) * (1.0 - uGlitch * 0.7));

  // night vision: green phosphor tube
  if (uNV > 0.0) {
    float Ln = dot(col, vec3(0.299, 0.587, 0.114));
    float gn = clamp(pow(Ln, 0.55) * 1.9, 0.0, 1.0);
    col = mix(col, vec3(0.12, 1.0, 0.3) * gn, uNV);
    float rr = length((vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0));
    col *= mix(1.0, smoothstep(0.64, 0.58, rr), uNV);
    col += uNV * (hash(uv * uRes + fract(uTime * 9.0) * 37.0) - 0.5) * 0.2;
  }
  // thermal: only inside the sight lens. Dim grey world, enemies glow orange, allies cool white.
  if (uTherm > 0.0) {
    vec2 asp = vec2(uRes.x / uRes.y, 1.0);
    float rt = length((vUv - 0.5) * asp);
    float lens = smoothstep(uThermR, uThermR - 0.006, rt);
    float Lt = dot(col, vec3(0.299, 0.587, 0.114));
    float base = 0.17 + clamp(pow(Lt, 0.9) * 0.45, 0.0, 0.4);     // grey floor so night maps stay readable
    float heatE = 0.0, heatF = 0.0;
    for (int i = 0; i < 10; i++) {
      float w = uHeatW[i];
      if (w > 0.0) {
        vec2 p = uv * asp, a = uHeat[i].xy * asp, b = uHeat[i].zw * asp;
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
        float d = length(pa - ba * h);
        float r = w * (0.75 + 0.35 * h);
        float hv = smoothstep(r, r * 0.3, d) * uHeatK[i];
        if (uHeatE[i] > 0.5) heatE = max(heatE, hv); else heatF = max(heatF, hv);
      }
    }
    vec3 th = vec3(base) * vec3(1.0, 0.98, 0.96);
    th = mix(th, vec3(0.8, 0.88, 0.95), heatF * 0.75);
    th = mix(th, vec3(1.0, 0.48, 0.06) * 1.2 + vec3(0.0, 0.25, 0.1) * smoothstep(0.7, 1.0, heatE), heatE);
    float ring = smoothstep(uThermR - 0.003, uThermR + 0.001, rt) * smoothstep(uThermR + 0.014, uThermR + 0.009, rt);
    col = mix(col, th, lens * uTherm);
    col = mix(col, vec3(0.01), ring * uTherm);
  }

  // sensor noise, stronger in the shadows
  float n = hash(uv * uRes + fract(uTime * 7.31) * 91.7) - 0.5;
  col += n * uGrain * (1.15 - lum);

  // scanlines
  col *= 1.0 - uScan * (0.5 + 0.5 * sin(uv.y * uRes.y * 3.14159));

  // vignette (red when hurt)
  float v = smoothstep(0.22, 0.85, length(c) * 1.25);
  col *= 1.0 - uVig * v;
  col = mix(col, col * vec3(1.0, 0.3, 0.3), uHurt * 0.55);
  col.r += uHurt * 0.3 * v;

  // distress: tunnel vision that pulses with the heartbeat
  float pulse = 0.5 + 0.5 * sin(uTime * (3.0 + uStress * 5.0));
  col *= 1.0 - uStress * smoothstep(0.15, 0.8, length(c) * 1.3) * (0.3 + 0.25 * pulse);

  // signal loss: static, rolling bar, fade
  if (uGlitch > 0.0) {
    float st = hash(uv * uRes * 0.5 + fract(uTime * 13.0) * 50.0);
    col = mix(col, vec3(st), uGlitch * 0.5 * (0.4 + 0.6 * step(0.5, hash(vec2(floor(uTime * 20.0), floor(uv.y * 40.0))))));
    col += uGlitch * 0.07 * sin(uv.y * 40.0 - uTime * 25.0);
    col *= 1.0 - smoothstep(0.8, 1.0, uGlitch) * 0.45;
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export class Bodycam {
  constructor(renderer, scale = 0.85) {
    this.renderer = renderer;
    this.scale = scale;
    this.rt = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthBuffer: true,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const C = CFG.cam;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: this.rt.texture },
        uRes: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uFish: { value: C.fisheye },
        uChroma: { value: C.chroma },
        uGrain: { value: C.grain },
        uVig: { value: C.vignette },
        uSat: { value: C.saturation },
        uCon: { value: C.contrast },
        uScan: { value: C.scanlines },
        uPix: { value: C.pixelate },
        uHurt: { value: 0 },
        uExposure: { value: 1 },
        uFlash: { value: 0 },
        uStress: { value: 0 },
        uGlitch: { value: 0 },
        uRain: { value: 0 },
        uTear: { value: 0 },
        uNV: { value: 0 },
        uTherm: { value: 0 },
        uHeat: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) },
        uHeatW: { value: new Array(10).fill(0) },
        uHeatE: { value: new Array(10).fill(0) },
        uHeatK: { value: new Array(10).fill(0) },
        uThermR: { value: 0.2 },
        uSun: { value: new THREE.Vector3(0.5, 0.5, 0) },
      },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(quad);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.bright = 1;
    this.fx = true;        // glitches + lens flare (settings)
    this.hold = 0; this.holdMax = 1;
    this.ae = 1; this.lastT = 0;
  }

  setNV(k) { this.mat.uniforms.uNV.value = k; }
  // heat: [{ fx, fy, hx, hy, w }] in screen uv (max 10); k = thermal blend 0..1
  setThermal(k, heat = [], radius = 0.2) {
    const u = this.mat.uniforms;
    u.uTherm.value = k;
    u.uThermR.value = radius;
    for (let i = 0; i < 10; i++) {
      const h = heat[i];
      if (h) { u.uHeat.value[i].set(h.fx, h.fy, h.hx, h.hy); u.uHeatW.value[i] = h.w; u.uHeatE.value[i] = h.e ? 1 : 0; u.uHeatK.value[i] = h.k ?? 1; } else u.uHeatW.value[i] = 0;
    }
  }
  setRain(k) { this.mat.uniforms.uRain.value = k; }
  // sun flare: uv position + strength (0 hides it)
  setSun(x, y, k) { this.mat.uniforms.uSun.value.set(x, y, this.fx ? k : 0); }

  // first-person mode: still camera-ish, but the lens distortion is eased off so sights stay honest
  setFirstPerson(fp) {
    const C = CFG.cam, u = this.mat.uniforms;
    u.uFish.value = fp ? C.fisheye * 0.3 : C.fisheye;
    u.uChroma.value = fp ? C.chroma * 0.5 : C.chroma;
  }

  resize(w, h, pr) {
    const rw = Math.max(2, Math.floor(w * pr * this.scale));
    const rh = Math.max(2, Math.floor(h * pr * this.scale));
    this.rt.setSize(rw, rh);
    this.mat.uniforms.uRes.value.set(rw, rh);
  }

  render(scene, camera, time, hurt, flash, stress = 0, glitch = 0) {
    const u = this.mat.uniforms;
    u.uTime.value = time;
    u.uHurt.value = hurt;
    u.uFlash.value = flash;
    u.uStress.value = stress;
    u.uGlitch.value = glitch;
    // auto-exposure: closes quickly on a bright flash, creeps back slowly (a sensor hunting for light)
    const dt = Math.min(0.1, Math.max(0, time - this.lastT)); this.lastT = time;
    const tgt = this.fx ? 1 - 0.2 * Math.min(1, flash * 1.6) : 1;
    this.ae += (tgt - this.ae) * Math.min(1, dt * (tgt < this.ae ? 16 : 1.3));
    u.uExposure.value = this.ae * this.bright * (1.0 + Math.sin(time * 2.3) * 0.015 + Math.sin(time * 11.0) * 0.008);
    const r = this.renderer;
    // dropped frames: keep showing the previous picture while the feed tears
    if (this.fx && this.hold === 0 && Math.random() < 0.0012 + stress * 0.003 + hurt * 0.006) {
      this.hold = this.holdMax = 2 + Math.floor(Math.random() * 4);
    }
    if (this.hold > 0) {
      u.uTear.value = this.hold / this.holdMax;
      this.hold--;
      r.setRenderTarget(null);
      r.render(this.quadScene, this.quadCam);
      return;
    }
    u.uTear.value = 0;
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
  }
}
