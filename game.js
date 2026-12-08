/* Last Light Home — an original first-person zombie survival shooter.
   Built on Three.js. Everything (models, textures, maps, sound) is generated in code. */
'use strict';
(() => {
// ---------------------------------------------------------------- setup
const G = Object.assign({ to: '', from: '', message: '', heroName: '' }, window.GIFT || {});
const HERO = String(G.heroName || '').trim() || 'Rae';
const clean = a => (Array.isArray(a) ? a : []).map(x => String(x || '').trim()).filter(Boolean);
const KEEPS = clean(G.keepsakes), SAFE_NOTES = clean(G.safeNotes);
const CODES = clean(G.secretCodes).map(c => c.replace(/\D/g, '')).filter(Boolean);
const LETTER = String(G.secretLetter || '').trim(), FROM = String(G.from || '').trim(), TO = String(G.to || '').trim();
// keepsakes are spread across the four chapters, two-ish per chapter
const keepsFor = ci => { const per = Math.ceil(KEEPS.length / 4), out = []; for (let i = ci * per; i < Math.min(KEEPS.length, (ci + 1) * per); i++) out.push(i); return out; };
const T = 40;        // logic tile size (px units)
const K = 1 / T;     // px -> meters (1 tile = 1 m)
const EYE = 1.62;    // eye height in meters
const WALL_H = 3.2;
const $ = s => document.querySelector(s);
const glc = $('#game'), hud = $('#hud'), hctx = hud.getContext('2d');
let W = 0, H = 0, DPR = 1;

var POST = { rt: null };
const GFX_HIGH = (() => { try { return localStorage.getItem('llh_gfx') !== '"low"'; } catch (e) { return true; } })();
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: true, powerPreference: 'high-performance' });
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 140);
camera.rotation.order = 'YXZ';
const vmCamera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
// dynamic resolution: if frames get slow during play, render fewer pixels; creep back up when there's headroom
let resScale = 1, slowT = 0, fastT = 0;
function adaptRes(ms) {
  if (ms > 24) { slowT += ms / 1000; fastT = 0; } else if (ms < 14) { fastT += ms / 1000; slowT = Math.max(0, slowT - ms / 1000); } else slowT = Math.max(0, slowT - ms / 2000);
  if (slowT > 2 && resScale > 0.55) { resScale = Math.max(0.55, Math.round((resScale - 0.15) * 100) / 100); slowT = 0; resize(); }
  else if (fastT > 6 && resScale < 1) { resScale = Math.min(1, Math.round((resScale + 0.1) * 100) / 100); fastT = 0; resize(); }
}
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  renderer.setPixelRatio((GFX_HIGH ? Math.min(DPR, 1.5) : 1) * resScale);
  if (typeof POST !== 'undefined' && POST.rt) POST.resize();
  renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  vmCamera.aspect = W / H; vmCamera.updateProjectionMatrix();
  hud.width = Math.round(W * DPR); hud.height = Math.round(H * DPR);
}
addEventListener('resize', resize); resize();

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rr = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const hyp = Math.hypot;
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }
function mulberry(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const fmt = s => { s = Math.max(0, Math.ceil(s)); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };
const store = {
  get(k, d) { try { const v = localStorage.getItem('llh_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('llh_' + k, JSON.stringify(v)); } catch (e) {} },
};

// ---------------------------------------------------------------- input
const keys = {}, pressed = {};
const mouse = { down: false };
let sens = clamp(+store.get('sens', 5) || 5, 1, 10);
let wasLocked = false;
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (!keys[k]) pressed[k] = true;
  keys[k] = true;
  if (mode === 'play' && [' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
  if (mode === 'reading') { if (k === 'escape') closeReading(); else if (k === 'enter' && !$('#s-keypad').hidden) tryCode(); return; }
  if (k === 'escape' || k === 'p') { if (mode === 'play') pause(); else if (mode === 'paused' && k === 'p') resume(); }
  if (k === 'm') { SFX.setMuted(!SFX.muted); updateMuteLabel(); }
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
document.addEventListener('mousemove', e => {
  if (mode !== 'play' || !S) return;
  const k = 0.00042 * sens;
  let mx = e.movementX || 0, my = e.movementY || 0;
  if (Math.abs(mx) > 300 || Math.abs(my) > 300) return; // ignore pointer-lock jumps
  if (S.P.pinnedBy) { mx *= 0.15; my *= 0.15; }
  S.P.ang += mx * k;
  S.P.pitch = clamp(S.P.pitch - my * k, -1.35, 1.35);
});
document.addEventListener('mousedown', e => {
  if (mode !== 'play') return;
  if (e.button === 0) mouse.down = true;
  if (e.button === 2) pressed.shove = true;
  lockPointer();
});
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });
addEventListener('wheel', e => { if (mode === 'play') { pressed.swap = true; e.preventDefault(); } }, { passive: false });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; if (mode === 'play') pause(); });
function lockPointer() {
  if (document.pointerLockElement === glc || !glc.requestPointerLock) return;
  try { const r = glc.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
}
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === glc;
  if (locked) wasLocked = true;
  else if (wasLocked && mode === 'play') pause();
  if (!locked) wasLocked = false;
});

// ---------------------------------------------------------------- audio (all synthesized)
const SFX = {
  ac: null, out: null, nb: null, muted: store.get('muted', false), last: {},
  init() {
    if (this.ac) { if (this.ac.state !== 'running') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ac = new AC(); } catch (e) { return; }
    const ac = this.ac;
    const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
    this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.7; this.out.connect(comp);
    // a long dark echo so every shot and scream rings through the streets
    try { const conv = ac.createConvolver(), len = ac.sampleRate * 2.6 | 0, ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); }
      conv.buffer = ir; const wet = ac.createGain(); wet.gain.value = 0.3; this.out.connect(conv); conv.connect(wet); wet.connect(comp); } catch (e) {}
    // dread pad: a slowly breathing minor-second cluster
    const pad = ac.createGain(); pad.gain.value = 0.0; pad.connect(this.out);
    const padF = ac.createBiquadFilter(); padF.type = 'lowpass'; padF.frequency.value = 500; padF.connect(pad);
    [110, 116.5, 164.8, 174.6].forEach(f => { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const og = ac.createGain(); og.gain.value = 0.25; o.connect(og); og.connect(padF); o.start(); });
    const lfo = ac.createOscillator(); lfo.frequency.value = 0.07; const lg = ac.createGain(); lg.gain.value = 0.018; lfo.connect(lg); lg.connect(pad.gain); lfo.start();
    pad.gain.value = 0.02; this.pad = pad;
    const len = ac.sampleRate * 2, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.nb = b;
    // ambience: low drone + wind
    const g = ac.createGain(); g.gain.value = 0.045; g.connect(this.out);
    [55, 55.7, 82.4].forEach(f => { const o = ac.createOscillator(); o.frequency.value = f; o.connect(g); o.start(); });
    const s = ac.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300;
    const ng = ac.createGain(); ng.gain.value = 0.1; s.connect(f); f.connect(ng); ng.connect(this.out); s.start();
  },
  setMuted(m) { this.muted = m; store.set('muted', m); if (this.out) this.out.gain.value = m ? 0 : 0.7; },
  thr(k, s) { const n = performance.now(); if (this.last[k] && n - this.last[k] < s * 1000) return true; this.last[k] = n; return false; },
  env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); },
  noise(dur, type, freq, q, vol, delay = 0, sweep = 0) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime + delay;
    const s = ac.createBufferSource(); s.buffer = this.nb;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    f.Q.value = q; const g = ac.createGain(); this.env(g, t, 0.004, vol, dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  },
  tone(freq, dur, type, vol, to = 0, delay = 0, attack = 0.005) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime + delay;
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ac.createGain(); this.env(g, t, attack, vol, dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  },
  shot(kind) {
    if (kind === 'pistol') { this.noise(0.16, 'lowpass', 3200, 0.7, 0.55, 0, 600); this.tone(160, 0.07, 'square', 0.18, 50); }
    else if (kind === 'shotgun') { this.noise(0.5, 'lowpass', 1800, 0.5, 1, 0, 200); this.tone(90, 0.22, 'sawtooth', 0.35, 35); this.click(0.35); this.click(0.45); }
    else if (kind === 'smg') { this.noise(0.08, 'lowpass', 4200, 0.8, 0.32, 0, 900); this.tone(220, 0.04, 'square', 0.1, 80); }
    else if (kind === 'magnum') { this.noise(0.4, 'lowpass', 2600, 0.6, 0.9, 0, 300); this.tone(110, 0.16, 'square', 0.3, 40); }
    else if (kind === 'sniper') { this.noise(0.7, 'lowpass', 3000, 0.5, 1, 0, 160); this.tone(80, 0.3, 'sawtooth', 0.35, 30); this.click(0.5); this.click(0.62); }
    else if (kind === 'launcher') { this.thump(); this.noise(0.25, 'bandpass', 500, 1, 0.3, 0, 200); }
    else { this.noise(0.12, 'lowpass', 3800, 0.8, 0.45, 0, 700); this.tone(190, 0.05, 'square', 0.15, 60); }
  },
  click(d = 0) { this.noise(0.03, 'highpass', 3000, 1, 0.25, d); },
  dry() { this.tone(1200, 0.03, 'square', 0.08); },
  reload() { this.click(0); this.click(0.35); this.noise(0.08, 'bandpass', 1500, 2, 0.25, 0.6); },
  groan(vol) {
    const ac = this.ac; if (!ac || vol < 0.01) return; const t = ac.currentTime;
    const o = ac.createOscillator(); o.type = 'sawtooth'; const f0 = rr(65, 120);
    o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * rr(0.65, 1.2), t + 1.1);
    const lfo = ac.createOscillator(); lfo.frequency.value = rr(4, 9); const lg = ac.createGain(); lg.gain.value = f0 * 0.07;
    lfo.connect(lg); lg.connect(o.frequency);
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = rr(300, 700); f.Q.value = 3;
    const g = ac.createGain(); this.env(g, t, 0.15, vol, 1.2);
    o.connect(f); f.connect(g); g.connect(this.out); o.start(t); lfo.start(t); o.stop(t + 1.3); lfo.stop(t + 1.3);
  },
  hiss() { this.noise(0.6, 'bandpass', 2400, 4, 0.25, 0, 900); },
  pounce() { this.noise(0.25, 'bandpass', 900, 1, 0.5); this.tone(300, 0.25, 'sawtooth', 0.2, 120); },
  scream() { this.tone(500, 1.7, 'sawtooth', 0.22, 1300, 0, 0.2); this.tone(510, 1.7, 'square', 0.08, 1250, 0, 0.2); this.noise(1.7, 'bandpass', 1500, 2, 0.3, 0, 3000); },
  roar() { this.tone(70, 1.1, 'sawtooth', 0.45, 40, 0, 0.1); this.noise(1.1, 'lowpass', 500, 1, 0.5, 0, 150); },
  thud() { this.tone(110, 0.12, 'sine', 0.4, 50); this.noise(0.08, 'lowpass', 600, 1, 0.3); },
  shove() { this.noise(0.12, 'lowpass', 900, 1, 0.4); },
  swish() { this.noise(0.22, 'bandpass', 2400, 4, 0.32); this.noise(0.14, 'highpass', 5000, 1, 0.12, 0.04); this.tone(900, 0.16, 'sine', 0.03, 300); },
  slice() { this.noise(0.1, 'lowpass', 1400, 1, 0.45, 0.05); this.tone(140, 0.12, 'triangle', 0.12, 60, 0.05); },
  step() { this.noise(0.08, 'lowpass', 320, 1, 0.16); },
  hit() { if (!this.thr('hit', 0.04)) this.noise(0.07, 'bandpass', 700, 1.5, 0.3); },
  hurt() { if (!this.thr('hurt', 0.35)) { this.tone(240, 0.18, 'square', 0.18, 110); this.noise(0.1, 'lowpass', 800, 1, 0.3); } },
  cough() { if (!this.thr('cough', 0.7)) { this.noise(0.12, 'bandpass', 600, 2, 0.35); this.noise(0.1, 'bandpass', 500, 2, 0.3, 0.2); } },
  burst() { this.noise(0.7, 'lowpass', 600, 1, 0.7, 0, 120); this.tone(80, 0.4, 'sine', 0.4, 30); },
  fire() { this.noise(1.2, 'lowpass', 1200, 0.7, 0.6, 0, 300); this.tone(60, 0.5, 'sine', 0.5, 30); },
  glass() { this.noise(0.15, 'highpass', 4000, 1, 0.35); },
  pickup() { this.tone(660, 0.08, 'sine', 0.2); this.tone(990, 0.12, 'sine', 0.2, 0, 0.07); },
  heal() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.2, 'sine', 0.15, 0, i * 0.09)); },
  horde() { this.tone(55, 2.6, 'sawtooth', 0.22, 0, 0, 1.2); this.tone(82.4, 2.6, 'sawtooth', 0.16, 0, 0, 1.2); this.tone(58, 2.6, 'sawtooth', 0.12, 0, 0, 1.2); },
  alarm(n) { for (let i = 0; i < n; i++) { this.tone(880, 0.22, 'square', 0.12, 0, i * 0.5); this.tone(660, 0.22, 'square', 0.12, 0, i * 0.5 + 0.25); } },
  beat(strong) { this.tone(strong ? 58 : 46, 0.22, 'triangle', strong ? 0.32 : 0.2, 30); },
  heart() { this.tone(60, 0.12, 'sine', 0.5, 40); this.tone(55, 0.12, 'sine', 0.35, 35, 0.22); },
  gate() { this.noise(1.4, 'lowpass', 400, 1, 0.6, 0, 1200); this.tone(120, 1.2, 'sawtooth', 0.15, 60); },
  horn() { this.tone(98, 2.4, 'sawtooth', 0.3, 0, 0, 0.3); this.tone(147, 2.4, 'sawtooth', 0.2, 0, 0, 0.3); },
  spit() { this.noise(0.35, 'bandpass', 700, 2, 0.4, 0, 250); this.tone(160, 0.3, 'sawtooth', 0.15, 70); },
  radio() { this.noise(0.25, 'bandpass', 1800, 2, 0.18); this.tone(1400, 0.06, 'square', 0.05, 0, 0.22); },
  paper() { this.noise(0.18, 'highpass', 3000, 1, 0.2); this.noise(0.12, 'highpass', 4000, 1, 0.15, 0.15); },
  stinger() { [233, 247, 349, 370, 466].forEach((f, i) => this.tone(f, 1.6, 'sawtooth', 0.09, f * 0.97, i * 0.012, 0.01)); this.noise(0.9, 'highpass', 2500, 1, 0.35, 0, 6000); this.tone(55, 1.2, 'sine', 0.5, 30); },
  distantScream() { const f = rr(500, 800); this.tone(f, 2.2, 'sawtooth', 0.05, f * 1.6, 0, 0.6); this.tone(f * 1.01, 2.2, 'square', 0.02, f * 1.5, 0, 0.6); this.noise(2.2, 'bandpass', 1200, 3, 0.05, 0, 2400); },
  clang() { [180, 263, 397, 521].forEach(f => this.tone(f, 2.5, 'triangle', 0.07, f * 0.98, 0, 0.002)); this.noise(0.2, 'bandpass', 900, 2, 0.2); },
  whisper() { for (let i = 0; i < 4; i++) this.noise(rr(0.2, 0.5), 'bandpass', rr(2500, 5000), 8, 0.12, i * rr(0.25, 0.45)); },
  growlNear() { this.tone(rr(70, 95), 0.9, 'sawtooth', 0.35, 50, 0, 0.05); this.noise(0.9, 'bandpass', 400, 2, 0.35); },
  flicker() { for (let i = 0; i < 5; i++) this.noise(0.03, 'highpass', 5000, 1, 0.15, i * rr(0.05, 0.2)); },
  coin() { if (!this.thr('coin', 0.05)) { this.tone(1320, 0.07, 'square', 0.06); this.tone(1980, 0.12, 'sine', 0.1, 0, 0.05); } },
  boom() { this.noise(1.1, 'lowpass', 1400, 0.7, 1, 0, 90); this.tone(70, 0.8, 'sine', 0.7, 25); this.tone(45, 1.0, 'sawtooth', 0.25, 20); },
  thump() { this.noise(0.12, 'lowpass', 700, 1, 0.5); this.tone(140, 0.12, 'sine', 0.3, 60); },
  inject() { this.noise(0.1, 'highpass', 5000, 1, 0.2); [440, 660, 880, 1100].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.12, 0, i * 0.05)); },
  breath(hard) { this.noise(hard ? 0.5 : 0.4, 'bandpass', hard ? 700 : 1000, 1.2, hard ? 0.09 : 0.05); this.noise(0.35, 'bandpass', 1300, 1.5, hard ? 0.06 : 0.035, hard ? 0.6 : 0.5); },
  chew(v) { if (v < 0.02 || this.thr('chew', 0.18)) return; this.noise(rr(0.08, 0.16), 'bandpass', rr(300, 600), 3, v); if (Math.random() < 0.4) this.noise(0.05, 'highpass', 2500, 1, v * 0.4, 0.08); },
  door() { this.tone(90, 0.4, 'square', 0.3, 40); this.noise(0.3, 'lowpass', 500, 1, 0.5); },
};

// ---------------------------------------------------------------- data
const DIFFS = {
  easy: { label: 'Story', dmg: 0.45, hp: 0.75, spawn: 0.65, mash: 4, hold: 0.75, respawn: false, reset: false, hint: 'Gentle. Weaker bites, and the dead stay dead, even after a revive. Good for enjoying the story.' },
  normal: { label: 'Survivor', dmg: 1, hp: 1, spawn: 1, mash: 7, hold: 1, respawn: false, reset: true, hint: 'The intended challenge. Cleared streets stay clear, but going back to a checkpoint brings the dead ahead of it back.' },
  hard: { label: 'Nightmare', dmg: 1.6, hp: 1.25, spawn: 1.35, mash: 10, hold: 1.2, respawn: true, reset: true, hint: 'Harder hits, and the city keeps sending more: stragglers, hordes and specials never stop.' },
};
let diffKey = store.get('diff', 'normal'); if (!DIFFS[diffKey]) diffKey = 'normal';
let D = DIFFS[diffKey];

const WEAPONS = {
  pistol: { name: 'Service pistol', dmg: 24, rate: 0.17, mag: 15, reload: 1.1, spread: 0.035, pellets: 1, pierce: 1, range: 900, max: Infinity, snd: 'pistol', kick: 2 },
  shotgun: { name: 'Pump shotgun', dmg: 15, rate: 0.72, mag: 8, reload: 2.1, spread: 0.2, pellets: 9, pierce: 1, range: 560, max: 64, snd: 'shotgun', kick: 7 },
  carbine: { name: 'Carbine', dmg: 30, rate: 0.095, mag: 40, reload: 2.0, spread: 0.045, pellets: 1, pierce: 2, range: 1000, max: 280, snd: 'rifle', kick: 2.5 },
  smg: { name: 'Machine pistol', dmg: 17, rate: 0.06, mag: 50, reload: 1.6, spread: 0.06, pellets: 1, pierce: 1, range: 800, max: 400, snd: 'smg', kick: 1.4 },
  autoshotgun: { name: 'Combat shotgun', dmg: 13, rate: 0.22, mag: 10, reload: 2.6, spread: 0.18, pellets: 8, pierce: 1, range: 520, max: 80, snd: 'shotgun', kick: 5 },
  rifle: { name: 'Hunting rifle', dmg: 115, rate: 0.9, mag: 5, reload: 2.4, spread: 0.004, pellets: 1, pierce: 4, range: 1500, max: 40, snd: 'sniper', kick: 8 },
  launcher: { name: 'Flare launcher', dmg: 0, rate: 0.85, mag: 6, reload: 2.8, spread: 0.01, pellets: 1, pierce: 0, range: 900, max: 24, snd: 'launcher', kick: 6, proj: true },
  revolver: { name: 'Revolver', dmg: 70, rate: 0.42, mag: 6, reload: 1.9, spread: 0.02, pellets: 1, pierce: 2, range: 1000, max: Infinity, snd: 'magnum', kick: 6, side: true },
};
const KATANA = { name: 'Katana', melee: true, dmg: 90, rate: 0.48, reach: 100, arc: 1.05, mag: 1, reload: 1, spread: 0, kick: 0 };
const SIDEARMS = ['pistol', 'revolver'];
const PRIMARIES = ['shotgun', 'carbine', 'smg', 'autoshotgun', 'rifle', 'launcher'];

const ZT = {
  common: { h: 1.85, sc: 1, hp: 34, r: 13, sp: [125, 205], dmg: 7, col: ['#6f7d63', '#7d7462', '#5f6f6a', '#857a6b', '#6a6578'] },
  leaper: { h: 1.35, sc: 1, hp: 130, r: 13, sp: [185, 185], dmg: 0, col: ['#3c4650'] },
  sporeback: { h: 1.8, sc: 1.12, hp: 60, r: 19, sp: [72, 72], dmg: 6, col: ['#8b8f48'] },
  howler: { h: 2.0, sc: 1.08, hp: 95, r: 12, sp: [150, 150], dmg: 5, col: ['#a8969c'] },
  juggernaut: { h: 2.9, sc: 1.6, hp: 1600, r: 28, sp: [118, 118], dmg: 24, col: ['#6e5a52'] },
  runner: { h: 1.8, sc: 0.95, hp: 22, r: 12, sp: [240, 270], dmg: 5, col: ['#3b4a5a', '#5a3b3b', '#2f2f2f'] },
  crawler: { h: 0.6, sc: 1, hp: 28, r: 13, sp: [70, 90], dmg: 9, col: ['#4f4a40', '#3e463a'] },
  riot: { h: 1.9, sc: 1.05, hp: 70, r: 15, sp: [110, 130], dmg: 10, col: ['#22303f'] },
  firebug: { h: 1.85, sc: 1, hp: 40, r: 13, sp: [150, 180], dmg: 8, col: ['#5a3a22'] },
  nest: { h: 1.5, sc: 1, hp: 650, r: 28, sp: [0, 0], dmg: 0, col: ['#5a1a14'] },
};
const COMMONS = new Set(['common', 'runner', 'crawler', 'riot', 'firebug']);
const isCommon = z => COMMONS.has(z.type);
// odds that a regular infected spawns as a variant, per chapter
const VARIANTS = [
  [['runner', 0.08], ['crawler', 0.06]],
  [['runner', 0.1], ['crawler', 0.1], ['riot', 0.05], ['firebug', 0.04]],
  [['runner', 0.12], ['crawler', 0.06], ['riot', 0.08], ['firebug', 0.08]],
  [['runner', 0.12], ['crawler', 0.06], ['riot', 0.1], ['firebug', 0.08]],
];
function rollVariant() { let r = Math.random(); for (const [t, p] of VARIANTS[S ? S.ch : 0] || []) { if (r < p) return t; r -= p; } return 'common'; }
const NAMES = { runner: 'Runner', crawler: 'Crawler', riot: 'Riot', firebug: 'Firebug', leaper: 'Leaper', sporeback: 'Sporeback', howler: 'Howler', juggernaut: 'Juggernaut' };

const CHAPTERS = [
  { name: 'Ashfall Avenue', sub: 'Downtown', rooms: 7, seed: 1337, dark: 0.9, density: 0.03, fog: 0.05, amb: 0.16,
    theme: { a: '#2a2c30', b: '#2e3035', wall: '#5a4d45', wallTop: '#6b5d53', face: '#2a2320', safe: '#1f3326', props: ['car', 'car', 'dumpster', 'crate', 'barrel'], lamps: ['#ffb45a'] },
    specials: ['leaper', 'sporeback'], ambient: [6, 10], horde: [110, 150], special: [38, 55], weapon: { room: 2, type: 'shotgun' }, extra: [['revolver', 3], ['smg', 5]],
    boss: 'foreman',
    intro: `Night three of the outbreak. ${HERO} is a paramedic. Theo, the kid brother, has been missing since the first night.\nThe last broadcast on the radio: the ferry Morning Star leaves Pier Nine at first light.\n\nIf Theo heard it, he went for the harbor. ${HERO} has a pistol, a flashlight, and a city full of the dead between here and the water.` },
  { name: 'The Long Drain', sub: 'Storm tunnels', rooms: 8, seed: 4242, dark: 0.95, density: 0.035, fog: 0.065, amb: 0.1, ceiling: true,
    theme: { a: '#1d2626', b: '#212b2b', wall: '#3d4a47', wallTop: '#4a5a56', face: '#1b2221', safe: '#1b3326', props: ['barrel', 'pipe', 'crate', 'pipe'], lamps: ['#9fe0d0', '#d8f0a0'] },
    specials: ['leaper', 'sporeback', 'howler'], ambient: [5, 9], horde: [95, 130], special: [32, 48], weapon: { room: 0, type: 'carbine' }, extra: [['smg', 2], ['autoshotgun', 4], ['rifle', 6]],
    boss: 'mother',
    intro: `Theo's chalk arrows lead underground.\nThe storm drains run under the rail yard and come out by the river. The air down here is thick with yellow spores, and the swollen ones all crawl toward the same place.\n\nSomeone left a carbine in the safe house.` },
  { name: 'Midnight Carnival', sub: 'Riverside fairground', rooms: 8, seed: 777, dark: 0.88, density: 0.04, event: 'gate', fog: 0.045, amb: 0.17,
    theme: { a: '#2a2228', b: '#2f262d', wall: '#5b3e4a', wallTop: '#6e4c5a', face: '#2a1a21', safe: '#1f3326', props: ['stall', 'crate', 'barrel', 'stall'], lamps: ['#ff6fb5', '#6fe3ff', '#ffd76f'] },
    specials: ['leaper', 'sporeback', 'howler'], ambient: [5, 8], horde: [90, 120], special: [28, 42], weapon: { room: 0, type: 'shotgun' }, extra: [['revolver', 2], ['rifle', 3], ['launcher', 5]],
    boss: 'ringmaster',
    intro: `The only road to the harbor runs through the riverside fairground, where Dad used to take them as kids.\nThe exit gate is chained to the ride generator. Starting it will light up the whole park, and every dead thing will hear it.\n\nTheo came through here. Something chased him out.` },
  { name: 'Harbor Light', sub: 'Finale', finale: true, seed: 99, dark: 0.82, density: 0.02, fog: 0.035, amb: 0.2, stars: true,
    theme: { a: '#24282b', b: '#282c30', wall: '#4a4f55', wallTop: '#5a6066', face: '#202326', safe: '#1f3326', props: ['container', 'crate', 'barrel', 'container'], lamps: ['#ffc77a'] },
    specials: ['leaper', 'sporeback', 'howler'], ambient: [5, 8], horde: [80, 110], special: [30, 45], weapon: null,
    boss: 'alpha',
    intro: `The harbor. Fog on the water, and somewhere out in it, the Morning Star.\nThe lighthouse beacon is the signal. Light it and the ferry comes. So will everything else in the city.\n\nHold the pier until dawn. Theo might be on that boat.` },
];
// ---------------------------------------------------------------- story
const VARGA = 'CAPT. VARGA · RADIO';
const ME = HERO.toUpperCase();
const STORY = [
  { // Chapter 1
    start: [['', '', 1.2], [VARGA, 'This is Captain Ines Varga of the ferry Morning Star. We are holding at Pier Nine. We leave at first light. If you can hear this, get to the harbor.'], [ME, 'Theo has been gone three days. If he heard that, he went for the harbor. So am I.']],
    notes: [
      { room: 1, text: `${HERO},\nThe phones are dead. I waited at the apartment for two days. The radio says there is a boat at the harbor, so I'm going.\nFollow my chalk arrows.\n— T` },
      { room: 4, text: `Saw a man in a hi-vis jacket at the bus depot. Huge. Wrong. He threw a car door like it was paper.\nI went around. If you come this way, don't let him corner you.\n— T` },
    ],
    bossLines: [[ME, 'Hi-vis jacket. Theo warned me about this one.']],
    bossDown: [[ME, 'Theo got past that thing? Of course he did. The arrows go into the storm drains.']],
    done: 'The safe house door holds. On the wall, in fresh chalk: an arrow, and the word DRAINS.',
  },
  { // Chapter 2
    start: [['', '', 1.2], [VARGA, 'Morning Star to anyone listening. There is a yellow bloom in the river. It is in the drains too. Stay away from the swollen ones.'], [ME, 'Theo went into the drains. Of course he did.']],
    notes: [
      { room: 0, text: `Found a carbine on a dead cop. Left it here for you. You're welcome.\nThe tunnels smell like rotten flowers.\n— T` },
      { room: 3, text: `The swollen ones all crawl the same way, deeper in. Toward the overflow chamber.\nI think something down there is making them.\n— T` },
      { room: 5, text: `I saw it. The thing in the chamber. It's huge and it's giving birth to them. Spores everywhere.\nI crawled out through a pipe. ${HERO}, you won't fit. Sorry.\n— T` },
    ],
    bossLines: [[ME, 'So this is where the bloom comes from.'], [VARGA, 'Whatever you are fighting down there, we can hear it from the harbor.']],
    bossDown: [[ME, 'The spores are thinning. Keep moving. Just keep moving.']],
    done: 'Daylight is two hours away. The arrows point toward music. The old fairground.',
  },
  { // Chapter 3
    start: [['', '', 1.2], [VARGA, 'We saw a light moving through the old fairground. If that is you, the harbor road is just past it. Two hours to dawn.'], [ME, 'Hold on, Captain. I am almost there.']],
    notes: [
      { room: 1, text: `Dad brought us here when I was six. You won me that ugly stuffed shark at the ring toss.\nI still have it in my bag. Don't tell anyone.\n— T` },
      { room: 3, text: `The exit gate is chained to the ride generator. When I started it, every light came on and everything screamed.\nSomething in a top hat came out of the funhouse. I ran. I'm sorry I ran.\n— T` },
    ],
    gateLines: [[ME, 'Come on, come on. Open.']],
    bossLines: [[ME, 'A top hat. Theo, you were not kidding.']],
    bossDown: [[VARGA, 'The whole park just went quiet. Whoever you are, you are close. Head for the lighthouse.']],
    done: 'Salt in the air. The lighthouse is dark, but it is right there.',
  },
  { // Finale
    start: [['', '', 1.2], [VARGA, 'I can see you on the harbor road! Light the lighthouse beacon so I know where to bring her in. It will be loud. Hold the pier until we dock.']],
    notes: [
      { at: 'beacon', text: `${HERO},\nI lit this beacon two nights ago and the whole city came for me. The Captain pulled me aboard just in time.\nI'm on the Morning Star. I told her you would come. Please come.\n— Theo` },
    ],
    beaconLines: [[VARGA, 'Beacon is lit! We are two and a half minutes out.'], [VARGA, `And ${HERO}... there is a boy here who will not stop asking about his sister.`], [ME, 'Theo. Hold on. I am coming.']],
    arriveLines: [[VARGA, 'We are at the pier, but something huge is on the dock! We cannot tie off with that thing there!']],
    bossLines: [],
    bossDown: [[VARGA, `Dock is clear! Run, ${HERO}! RUN!`]],
  },
];
const TOTAL_NOTES = STORY.reduce((n, s) => n + s.notes.length, 0);
const BOSSES = {
  foreman: { id: 'foreman', name: 'THE FOREMAN', base: 'juggernaut', hp: 1500, sc: 1.85, r: 32, speed: 122, cloth: '#c9a227', hat: 'hard', title: 'He ran the bus depot. Now he guards it.' },
  mother: { id: 'mother', name: 'THE MOTHER', base: 'sporeback', hp: 2000, sc: 1.7, r: 34, speed: 42, cloth: '#6a6e30', title: 'Where the bloom is born.' },
  ringmaster: { id: 'ringmaster', name: 'THE RINGMASTER', base: 'howler', hp: 1500, sc: 1.45, r: 18, speed: 205, cloth: '#5a1420', hat: 'top', title: 'The show must go on.' },
  alpha: { id: 'alpha', name: 'THE ALPHA', base: 'juggernaut', hp: 3200, sc: 2.2, r: 38, speed: 126, cloth: '#3a2a24', title: 'The last thing between you and dawn.' },
};

const PROP_H = { panel: 14, car: 14, dumpster: 13, crate: 9, barrel: 10, pipe: 8, stall: 24, container: 26, generator: 11 };
const PROP_COLS = { car: ['#5b6b7a', '#7a3b32', '#3f5a3c', '#8a7d5a', '#555', '#2f4a66'], dumpster: ['#2f5a3c', '#3c4a6a'], crate: ['#7a5a35', '#6b4e2e'], barrel: ['#8a3a26', '#3a5a7a', '#7a6a2a'], pipe: ['#5a6268'], stall: ['#c2402f', '#2f7ac2', '#c2a02f'], container: ['#8a3a26', '#2f5a7a', '#4a6a3a', '#9a7a2a'], generator: ['#c9a227'], panel: ['#6a6f75'] };

// ---------------------------------------------------------------- level generation
function genLevel(chi, seed) {
  const C = CHAPTERS[chi];
  C.runSeed = seed != null ? seed : Math.random() * 1e6 | 0; // a new layout every time you play (a saved run keeps its own)
  return C.finale ? genFinale(C) : genChain(C);
}
function baseLevel(GW, GH, C) {
  return { GW, GH, ph: new Uint8Array(GW * GH), grid: new Uint8Array(GW * GH).fill(1), props: [], lights: [], pickups: [], idle: [], rooms: [], C };
}
function finishLevel(L, R) {
  const { GW, GH, grid } = L;
  // never leave a pickup inside a prop or wall: nudge it to the nearest open tile
  L.pickups.forEach(pk => {
    const tx = pk.x / T | 0, ty = pk.y / T | 0; if (gridAt(L, tx, ty) === 0) return;
    for (let rad = 1; rad < 5; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) if (gridAt(L, tx + dx, ty + dy) === 0) { pk.x = (tx + dx + 0.5) * T; pk.y = (ty + dy + 0.5) * T; return; }
  });
  L.shade = new Float32Array(GW * GH); for (let i = 0; i < L.shade.length; i++) L.shade[i] = R();
  L.edge = new Uint8Array(GW * GH);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    if (grid[y * GW + x] !== 1) continue;
    let e = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const g = gridAt(L, x + dx, y + dy); if (g !== 1 && g !== 255) e = 1; }
    L.edge[y * GW + x] = e;
  }
  L.details = [];
  for (let i = 0; i < GW * GH * 0.04; i++) { const x = R() * GW | 0, y = R() * GH | 0; if (grid[y * GW + x] === 0) L.details.push({ x: (x + R()) * T, y: (y + R()) * T, k: R() * 3 | 0, r: 6 + R() * 14, a: R() * TAU }); }
  L.floorTiles = [];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (grid[y * GW + x] === 0 && !(L.noSpawn && L.noSpawn(x, y))) L.floorTiles.push(y * GW + x);
  return L;
}
function gridAt(L, x, y) { return x < 0 || y < 0 || x >= L.GW || y >= L.GH ? 255 : L.grid[y * L.GW + x]; }
const inRect = (r, tx, ty) => tx >= r.x && ty >= r.y && tx < r.x + r.w && ty < r.y + r.h;

function placeProps(L, R, r, n, avoid) {
  const { GW, grid } = L, C = L.C;
  const isF = (x, y) => gridAt(L, x, y) === 0;
  let placed = 0;
  for (let k = 0; k < n * 6 && placed < n; k++) {
    const type = C.theme.props[R() * C.theme.props.length | 0];
    let w = 1, h = 1;
    if (type === 'car' || type === 'pipe') { if (R() < 0.5) { w = 2; } else { h = 2; } }
    if (type === 'dumpster') w = 2;
    if (type === 'stall') { w = 2; h = 2; }
    if (type === 'container') { if (R() < 0.6) w = 3; else h = 3; }
    const tx = r.x + 1 + Math.floor(R() * Math.max(1, r.w - 1 - w));
    const ty = r.y + 1 + Math.floor(R() * Math.max(1, r.h - 1 - h));
    let ok = true;
    for (let y = ty - 1; y <= ty + h && ok; y++) for (let x = tx - 1; x <= tx + w; x++) { if (!isF(x, y)) { ok = false; break; } }
    for (let y = ty; y < ty + h && ok; y++) for (let x = tx; x < tx + w; x++) { if (avoid(x, y)) { ok = false; break; } }
    if (!ok) continue;
    for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) { grid[y * GW + x] = 2; L.ph[y * GW + x] = PROP_H[type]; }
    const cols = PROP_COLS[type];
    L.props.push({ type, x: tx, y: ty, w, h, col: cols[R() * cols.length | 0], s: R() });
    placed++;
  }
}
function randFloorIn(L, R, r, avoid) {
  for (let i = 0; i < 60; i++) {
    const x = r.x + Math.floor(R() * r.w), y = r.y + Math.floor(R() * r.h);
    if (gridAt(L, x, y) === 0 && !(avoid && avoid(x, y))) return { x: (x + 0.5) * T, y: (y + 0.5) * T, tx: x, ty: y };
  }
  return { x: (r.x + r.w / 2) * T, y: (r.y + r.h / 2) * T };
}

function genChain(C) {
  const CI = CHAPTERS.indexOf(C);
  const R = mulberry(C.seed + (C.runSeed || 0));
  const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
  const GH = 46, rooms = [];
  let x = 2;
  for (let i = 0; i < C.rooms; i++) {
    const safe = i === 0 || i === C.rooms - 1;
    const arena = i === C.rooms - 2;
    const w = safe ? 7 : arena ? ri(18, 20) : ri(10, 17), h = safe ? 7 : arena ? ri(13, 15) : ri(8, 14);
    const y = ri(2, GH - h - 2);
    rooms.push({ x, y, w, h, safe, cx: x + (w >> 1), cy: y + (h >> 1) });
    x += w + ri(4, 9);
  }
  const L = baseLevel(x + 2, GH, C);
  const { GW, grid } = L;
  L.rooms = rooms;
  const set = (tx, ty, v) => { if (tx > 0 && ty > 0 && tx < GW - 1 && ty < GH - 1) grid[ty * GW + tx] = v; };
  rooms.forEach(r => { for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) set(xx, yy, 0); });
  for (let i = 0; i < rooms.length - 1; i++) {
    const a = rooms[i], b = rooms[i + 1], cw = (a.safe || b.safe) ? 2 : 3;
    const y0 = Math.min(a.cy, b.cy), y1 = Math.max(a.cy, b.cy);
    for (let yy = y0 - 1; yy <= y1 + 1; yy++) for (let k = -1; k < cw - 1; k++) set(a.cx + k, yy, 0);
    for (let xx = a.cx - 1; xx <= b.cx; xx++) for (let k = -1; k < cw - 1; k++) set(xx, b.cy + k, 0);
  }
  L.startRoom = rooms[0]; L.endRoom = rooms[rooms.length - 1];
  L.noSpawn = (tx, ty) => inRect(L.startRoom, tx, ty) || inRect(L.endRoom, tx, ty);
  const cross = r => (tx, ty) => Math.abs(tx - r.cx) <= 2 || Math.abs(ty - r.cy) <= 2;
  // room shapes: pillared halls and rooms split by broken partitions
  rooms.forEach((r, i) => {
    if (r.safe || i === rooms.length - 2) return;
    r.shape = ['open', 'pillars', 'partition', 'pillars', 'partition'][R() * 5 | 0];
    if (r.shape === 'pillars') for (let yy = r.y + 2; yy < r.y + r.h - 2; yy += 3) for (let xx = r.x + 2; xx < r.x + r.w - 2; xx += 4) { if (!cross(r)(xx, yy)) set(xx, yy, 1); }
    if (r.shape === 'partition') {
      if (r.w >= 12) { const px = r.x + (R() < 0.5 ? 3 : r.w - 4); for (let yy = r.y + 1; yy < r.y + r.h - 1; yy++) if (!cross(r)(px, yy) && R() > 0.12) set(px, yy, 1); }
      if (r.h >= 10) { const py = r.y + (R() < 0.5 ? 2 : r.h - 3); for (let xx = r.x + 1; xx < r.x + r.w - 1; xx++) if (!cross(r)(xx, py) && R() > 0.12) set(xx, py, 1); }
    }
  });
  // side closets: small rooms off the main path, with supplies (and sometimes someone sleeping)
  L.closets = [];
  const addCloset = r => {
    const cw = 5, ch = 4;
    for (let tr = 0; tr < 8; tr++) {
      const up = R() < 0.5, x0 = r.x + 1 + Math.floor(R() * Math.max(1, r.w - cw - 1)), y0 = up ? r.y - 1 - ch : r.y + r.h + 1, doorY = up ? r.y - 1 : r.y + r.h;
      if (y0 < 2 || y0 + ch > GH - 2) continue;
      let ok = true;
      for (let yy = y0 - 1; yy <= y0 + ch && ok; yy++) for (let xx = x0 - 1; xx <= x0 + cw; xx++) if (gridAt(L, xx, yy) !== 1) { ok = false; break; }
      if (!ok) continue;
      for (let yy = y0; yy < y0 + ch; yy++) for (let xx = x0; xx < x0 + cw; xx++) set(xx, yy, 0);
      const dx = x0 + 1 + Math.floor(R() * (cw - 2)); set(dx, doorY, 0); set(dx + 1, doorY, 0);
      const c = { x: x0, y: y0, w: cw, h: ch, cx: x0 + 2, cy: y0 + 1, room: r }; L.closets.push(c); return c;
    }
    return null;
  };
  // mid-chapter set pieces, different each run
  L.events = [];
  const kinds = ['fuse', 'hold', 'nest', 'trap', 'blackout'].filter(k => !(C.event === 'gate' && k === 'hold'));
  for (let i = kinds.length - 1; i > 0; i--) { const j = R() * (i + 1) | 0; [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  const maxK = rooms.length - 4, picks = [];
  const k1 = 1 + Math.floor(R() * Math.max(1, maxK)); picks.push(k1);
  const rest = []; for (let k = 1; k <= maxK; k++) if (Math.abs(k - k1) >= 2) rest.push(k);
  if (!rest.length) for (let k = 1; k <= maxK; k++) if (k !== k1) rest.push(k);
  if (rest.length) picks.push(rest[R() * rest.length | 0]);
  // two neighbouring rooms would share a doorway: never let the later one be a lock-in trap
  if (picks.length === 2 && Math.abs(picks[0] - picks[1]) === 1 && kinds[1] === 'trap') [kinds[1], kinds[2]] = [kinds[2], kinds[1]];
  picks.sort((a, b) => a - b).forEach((k, n) => L.events.push({ kind: kinds[n], k, state: 'idle', tiles: [], t: 0 }));
  const doorTiles = b => { const out = [], gx = b.x - 2; for (let yy = b.cy - 2; yy <= b.cy + 2; yy++) if (grid[yy * GW + gx] === 0) out.push(yy * GW + gx); return out; };
  const panelSpot = r => randFloorIn(L, R, { x: r.x + Math.floor(r.w * 0.55), y: r.y + 1, w: Math.ceil(r.w * 0.45) - 1, h: r.h - 2 }, (tx, ty) => cross(r)(tx, ty) || gridAt(L, tx - 1, ty) !== 0 || gridAt(L, tx + 1, ty) !== 0 || gridAt(L, tx, ty - 1) !== 0 || gridAt(L, tx, ty + 1) !== 0);
  for (const e of L.events) {
    const r = rooms[e.k], b = rooms[e.k + 1];
    if (e.kind === 'trap') { e.inTiles = doorTiles(r); e.outTiles = doorTiles(b); continue; }
    if (e.kind === 'blackout') continue;
    e.tiles = doorTiles(b); e.tiles.forEach(i => grid[i] = 4);
    if (e.kind === 'fuse' || e.kind === 'hold') {
      const sp = panelSpot(r);
      if (sp.tx != null) { grid[sp.ty * GW + sp.tx] = 2; L.ph[sp.ty * GW + sp.tx] = PROP_H.panel; L.props.push({ type: 'panel', x: sp.tx, y: sp.ty, w: 1, h: 1, col: PROP_COLS.panel[0], s: 0, ev: e }); }
      e.panel = { x: sp.x, y: sp.y };
    }
    if (e.kind === 'fuse') {
      const c = addCloset(rooms[e.k - 1]) || addCloset(r);
      const f = c ? { x: (c.x + c.w / 2) * T, y: (c.y + c.h / 2) * T } : randFloorIn(L, R, { x: rooms[e.k - 1].x + 1, y: rooms[e.k - 1].y + 1, w: rooms[e.k - 1].w - 2, h: rooms[e.k - 1].h - 2 }, cross(rooms[e.k - 1]));
      L.pickups.push({ type: 'fuse', x: f.x, y: f.y }); e.fuseCloset = c;
    }
    if (e.kind === 'nest') { const sp = randFloorIn(L, R, { x: r.x + Math.floor(r.w * 0.6), y: r.y + 2, w: Math.max(1, Math.floor(r.w * 0.4) - 2), h: r.h - 4 }, cross(r)); L.idle.push({ x: sp.x, y: sp.y, type: 'nest', ev: e }); }
  }
  rooms.forEach((r, i) => { if (!r.safe && i < rooms.length - 2 && R() < 0.45) addCloset(r); });
  { // keepsakes hide at the back of side closets
    const want = keepsFor(CI), free = () => L.closets.filter(c => !c.keep && !L.events.some(e => e.fuseCloset === c));
    for (let t = 0; t < 30 && free().length < want.length; t++) { const r = rooms[1 + Math.floor(R() * (rooms.length - 3))]; if (!r.safe) addCloset(r); }
    const fc = free();
    want.forEach((ki, j) => {
      const c = fc[Math.floor((j + 0.5) * fc.length / want.length)];
      if (c && !c.keep) { c.keep = true; L.pickups.push({ type: 'keep', ki, x: (c.x + 2.5) * T, y: (c.y + (c.y < c.room.y ? 0.5 : c.h - 0.5)) * T }); }
      else { const r = rooms[1 + Math.floor(R() * (rooms.length - 3))], p = randFloorIn(L, R, r); L.pickups.push({ type: 'keep', ki, x: p.x, y: p.y }); }
    });
  }
  L.closets.forEach(c => {
    if (L.events.some(e => e.fuseCloset === c)) return;
    const p1 = { x: (c.x + 1.5) * T, y: (c.y + 1.5) * T }, p2 = { x: (c.x + 3.5) * T, y: (c.y + 2.5) * T };
    L.pickups.push({ type: 'ammo', x: p1.x, y: p1.y });
    L.pickups.push({ type: pick(['medkit', 'adrenaline', 'firebomb', 'bandage', 'bandage']), x: p2.x, y: p2.y });
    if (R() < 0.4) L.idle.push({ x: (c.x + 2.5) * T, y: (c.y + 1.5) * T, type: 'common', pose: 'sleep' });
    L.lights.push({ x: (c.x + 2.5) * T, y: (c.y + 2) * T, r: 110, col: '#ffb45a', f: 1 });
  });
  // gate event
  if (C.event === 'gate') {
    const k = rooms.length - 3, a = rooms[k], b = rooms[k + 1], gx = b.x - 2;
    L.gate = { tiles: [], room: k };
    for (let yy = b.cy - 2; yy <= b.cy + 2; yy++) if (grid[yy * GW + gx] === 0) { grid[yy * GW + gx] = 4; L.gate.tiles.push(yy * GW + gx); }
    const sp = randFloorIn(L, R, { x: a.x + 1, y: a.y + 1, w: a.w - 2, h: a.h - 2 }, (tx, ty) => cross(a)(tx, ty) || gridAt(L, tx - 1, ty) !== 0 || gridAt(L, tx + 1, ty) !== 0 || gridAt(L, tx, ty - 1) !== 0 || gridAt(L, tx, ty + 1) !== 0);
    grid[(sp.ty | 0) * GW + (sp.tx | 0)] = 2; L.ph[(sp.ty | 0) * GW + (sp.tx | 0)] = PROP_H.generator;
    L.props.push({ type: 'generator', x: sp.tx, y: sp.ty, w: 1, h: 1, col: PROP_COLS.generator[0], s: 0 });
    L.lever = { x: sp.x, y: sp.y };
    L.lights.push({ x: (gx + 0.5) * T, y: (b.cy + 0.5) * T, r: 160, col: '#ff4040', f: 0.5 });
  }
  // boss arena: the room before the safe house; its exit stays locked until the boss falls
  L.arena = rooms[rooms.length - 2];
  { const b = L.endRoom, gx = b.x - 2; L.bossGate = { tiles: [] };
    for (let yy = b.cy - 2; yy <= b.cy + 2; yy++) if (grid[yy * GW + gx] === 0) { grid[yy * GW + gx] = 4; L.bossGate.tiles.push(yy * GW + gx); }
    L.lights.push({ x: (gx + 0.5) * T, y: (b.cy + 0.5) * T, r: 150, col: '#ff4040', f: 0 }); }
  STORY[CI].notes.forEach(n => {
    const r = rooms[n.room];
    const p = n.room === 0 ? { x: (r.x + 3.5) * T, y: (r.y + 1.5) * T } : randFloorIn(L, R, { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 }, cross(r));
    L.pickups.push({ type: 'note', x: p.x, y: p.y, text: n.text });
  });
  L.noteTotal = STORY[CI].notes.length;
  let meds = 0, bombs = 0;
  rooms.forEach((r, i) => {
    if (r.safe) {
      L.lights.push({ x: (r.cx + 0.5) * T, y: (r.cy + 0.5) * T, r: 230, col: '#7dffb0', f: 0, safe: true });
      return;
    }
    placeProps(L, R, r, Math.round(r.w * r.h * (r === L.arena ? 0.02 : 0.045)), cross(r));
    const nl = ri(1, 2);
    for (let j = 0; j < nl; j++) { const p = randFloorIn(L, R, r); L.lights.push({ x: p.x, y: p.y, r: ri(150, 230), col: C.theme.lamps[R() * C.theme.lamps.length | 0], f: R() < 0.4 ? 1 : 0 }); }
    const area = r.w * r.h;
    const nz = Math.round(area * C.density * (i === 1 ? 0.5 : 1));
    for (let j = 0; j < nz; j++) { const p = randFloorIn(L, R, r); const q = R(); L.idle.push({ x: p.x, y: p.y, type: 'common', pose: q < 0.22 ? 'sleep' : q < 0.36 ? 'feed' : null }); }
    const pickRoll = R();
    const p = randFloorIn(L, R, r, cross(r));
    if (pickRoll < 0.4) L.pickups.push({ type: 'ammo', x: p.x, y: p.y });
    else if (pickRoll < 0.65 && meds < 2) { L.pickups.push({ type: 'medkit', x: p.x, y: p.y }); meds++; }
    else if (pickRoll < 0.9 && bombs < 3) { L.pickups.push({ type: 'firebomb', x: p.x, y: p.y }); bombs++; }
    else L.pickups.push({ type: R() < 0.5 ? 'bandage' : 'adrenaline', x: p.x, y: p.y });
    if (i > 0 && R() < 0.45) { const q = randFloorIn(L, R, r, cross(r)); L.pickups.push({ type: R() < 0.7 ? 'bandage' : 'adrenaline', x: q.x, y: q.y }); }
    if (R() < 0.35) { const q = randFloorIn(L, R, r, cross(r)); L.pickups.push({ type: 'ammo', x: q.x, y: q.y }); }
  });
  // safe room supplies
  const s0 = rooms[0];
  L.pickups.push({ type: 'medkit', x: (s0.x + 1.5) * T, y: (s0.y + 1.5) * T });
  L.pickups.push({ type: 'ammo', x: (s0.x + 1.5) * T, y: (s0.y + s0.h - 1.5) * T });
  if (C.weapon) {
    const r = rooms[C.weapon.room];
    const p = C.weapon.room === 0 ? { x: (r.x + r.w - 1.5) * T, y: (r.y + 1.5) * T } : randFloorIn(L, R, r, cross(r));
    L.pickups.push({ type: C.weapon.type, x: p.x, y: p.y });
    if (C.weapon.room === 0) L.pickups.push({ type: C.weapon.type === 'carbine' ? 'shotgun' : 'carbine', x: (r.x + r.w - 1.5) * T, y: (r.y + r.h - 1.5) * T });
  }
  (C.extra || []).forEach(([type, ri_]) => { const r = rooms[Math.min(ri_, rooms.length - 3)]; const p = randFloorIn(L, R, r, cross(r)); L.pickups.push({ type, x: p.x, y: p.y }); });
  L.start = { x: (s0.x + 2.5) * T, y: (s0.cy + 0.5) * T };
  if (SAFE_NOTES[CI]) L.pickups.push({ type: 'pinned', text: SAFE_NOTES[CI], x: (s0.x + 4.5) * T, y: (s0.cy + 0.5) * T });
  L.exit = { x: (L.endRoom.cx + 0.5) * T, y: (L.endRoom.cy + 0.5) * T };
  return finishLevel(L, R);
}

function genFinale(C) {
  const R = mulberry(C.seed);
  const GW = 64, GH = 58;
  const L = baseLevel(GW, GH, C);
  const { grid } = L;
  const landBottom = GH - 11; // first water row
  for (let y = 2; y < GH - 2; y++) for (let x = 2; x < GW - 2; x++) grid[y * GW + x] = y >= landBottom ? 5 : 0;
  L.dock = { x: 29, y: landBottom, w: 6, h: GH - 2 - landBottom };
  for (let y = L.dock.y; y < L.dock.y + L.dock.h; y++) for (let x = L.dock.x; x < L.dock.x + L.dock.w; x++) grid[y * GW + x] = 0;
  // lighthouse
  const lh = { x: 32, y: 10 };
  for (let y = lh.y - 3; y <= lh.y + 3; y++) for (let x = lh.x - 3; x <= lh.x + 3; x++) if (hyp(x + 0.5 - (lh.x + 0.5), y + 0.5 - (lh.y + 0.5)) < 2.7) grid[y * GW + x] = 1;
  L.lighthouse = { x: (lh.x + 0.5) * T, y: (lh.y + 0.5) * T };
  L.beacon = { x: (lh.x + 0.5) * T, y: (lh.y + 3.6) * T };
  // warehouses (solid blocks) along the sides
  const blocks = [[4, 5, 8, 5], [50, 6, 9, 6], [4, 22, 6, 8], [53, 24, 6, 7], [14, 33, 7, 4], [44, 34, 8, 4]];
  blocks.forEach(([bx, by, bw, bh]) => { for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) grid[y * GW + x] = 1; });
  // the quiet room: a locked storeroom in the west warehouse, opened by a code only she knows
  if (LETTER && CODES.length) {
    const sr = { x: 5, y: 23, w: 4, h: 6 };
    for (let y = sr.y; y < sr.y + sr.h; y++) for (let x = sr.x; x < sr.x + sr.w; x++) grid[y * GW + x] = 0;
    const door = [29 * GW + 6, 29 * GW + 7]; door.forEach(i => grid[i] = 4);
    L.secret = { room: sr, box: { x: 3, y: 21, w: 8, h: 12 }, door, open: false, pad: { x: 7 * T, y: 30.2 * T } };
    L.pickups.push({ type: 'letter', x: 7 * T, y: 25.2 * T });
  }
  const avoid = (tx, ty) => (tx >= 27 && tx <= 37 && ty >= 12) || (tx < 13 && ty > landBottom - 9) || hyp(tx - lh.x, ty - lh.y) < 6 || (L.secret && inRect(L.secret.box, tx, ty));
  placeProps(L, R, { x: 2, y: 2, w: GW - 4, h: landBottom - 3 }, 46, avoid);
  L.rooms = [];
  L.start = { x: 6.5 * T, y: (landBottom - 3.5) * T };
  L.exit = { x: (L.dock.x + 3) * T, y: (L.dock.y + L.dock.h - 1.5) * T };
  L.escape = { x: L.dock.x, y: L.dock.y + L.dock.h - 3, w: L.dock.w, h: 3 };
  L.noSpawn = (tx, ty) => inRect(L.dock, tx, ty) || (tx < 13 && ty > landBottom - 9) || (L.secret && inRect(L.secret.room, tx, ty));
  if (SAFE_NOTES[3]) L.pickups.push({ type: 'pinned', text: SAFE_NOTES[3], x: 8.5 * T, y: (landBottom - 3.5) * T });
  keepsFor(3).forEach((ki, j) => { const [x, y] = [[55, 3], [60, 27], [3, 15], [60, 44]][j % 4]; L.pickups.push({ type: 'keep', ki, x: (x + 0.5) * T, y: (y + 0.5) * T }); });
  const lampSpots = [[31, 20], [33, 30], [31, 40], [20, 15], [44, 15], [12, 40], [52, 42], [20, 28], [44, 28], [L.dock.x, landBottom + 6], [L.dock.x + 5, landBottom + 6]];
  lampSpots.forEach(([x, y]) => L.lights.push({ x: (x + 0.5) * T, y: (y + 0.5) * T, r: 190, col: C.theme.lamps[0], f: R() < 0.3 ? 1 : 0 }));
  L.lights.push({ x: L.start.x, y: L.start.y, r: 200, col: '#7dffb0', f: 0, safe: true });
  for (let i = 0; i < 14; i++) { const p = randFloorIn(L, R, { x: 14, y: 3, w: 48, h: landBottom - 6 }, avoid); L.idle.push({ x: p.x, y: p.y, type: 'common' }); }
  const sup = [['medkit', 8, landBottom - 5], ['ammo', 5, landBottom - 6], ['firebomb', 9, landBottom - 2], ['medkit', 24, 13], ['ammo', 40, 13], ['firebomb', 36, 20], ['ammo', 26, 36], ['medkit', 39, 36], ['ammo', 31, 26], ['firebomb', 28, 30]];
  sup.forEach(([type, x, y]) => { if (gridAt(L, x, y) === 0) L.pickups.push({ type, x: (x + 0.5) * T, y: (y + 0.5) * T }); });
  L.pickups.push({ type: 'carbine', x: 10.5 * T, y: (landBottom - 6.5) * T });
  L.pickups.push({ type: 'note', x: L.beacon.x + 1.6 * T, y: L.beacon.y + 0.4 * T, text: STORY[3].notes[0].text });
  L.noteTotal = 1;
  L.pickups.push({ type: 'shotgun', x: 4.5 * T, y: (landBottom - 2.5) * T });
  [['launcher', 7, landBottom - 7], ['autoshotgun', 11, landBottom - 3], ['rifle', 3, landBottom - 5], ['adrenaline', 24, 20], ['bandage', 40, 24], ['bandage', 20, 34], ['adrenaline', 42, 38]]
    .forEach(([type, x, y]) => { for (let k = 0; k < 9; k++) { const xx = x + (k % 3) - 1, yy = y + ((k / 3) | 0) - 1; if (gridAt(L, xx, yy) === 0) { L.pickups.push({ type, x: (xx + 0.5) * T, y: (yy + 0.5) * T }); break; } } });
  return finishLevel(L, R);
}


// ---------------------------------------------------------------- session state
let mode = 'menu';
let S = null;
let lastLoadout = null; // loadout at chapter start (for retries)

function freshLoadout(ch) {
  return {
    hp: 100,
    primary: ch >= 2 ? { type: 'carbine', mag: 40, reserve: 200 } : ch >= 1 ? { type: 'shotgun', mag: 8, reserve: 40 } : null,
    pistolMag: 15, side: 'pistol', medkits: ch >= 1 ? 1 : 0, firebombs: ch >= 1 ? 1 : 0, adrenaline: 0,
    coins: ch * 150, magMul: 1, dmgMul: 1, maxHp: 100, perks: [],
    totals: { kills: 0, specials: 0, shots: 0, hits: 0, dmg: 0, time: 0 },
  };
}
const cloneLoadout = l => JSON.parse(JSON.stringify(l));

function startChapter(chi, loadout, mid, startLo) {
  const L = genLevel(chi, mid ? mid.runSeed : null);
  const C = CHAPTERS[chi];
  lastLoadout = cloneLoadout(startLo || loadout);
  // face toward the first exit of the start area
  const startAng = L.startRoom ? 0 : -Math.PI / 4;
  const P = {
    x: L.start.x, y: L.start.y, r: 14, hp: loadout.hp, ang: startAng, pitch: 0,
    weapon: loadout.primary ? 'primary' : 'pistol', swing: 0, lightOff: false, primary: loadout.primary ? { ...loadout.primary } : null,
    pistolMag: loadout.pistolMag, medkits: loadout.medkits, firebombs: loadout.firebombs,
    fuse: false, side: loadout.side || 'pistol', adrenaline: loadout.adrenaline || 0, coins: loadout.coins || 0, adrenT: 0,
    magMul: loadout.magMul || 1, dmgMul: loadout.dmgMul || 1, maxHp: loadout.maxHp || 100, perks: (loadout.perks || []).slice(),
    fireCd: 0, reloadT: 0, healT: 0, shoveCd: 0, shoveAnim: 0, throwCd: 0, pinnedBy: null, mash: 0, hurt: 0,
    step: 0, stepT: 0, moving: false, sprint: false, kick: 0, swapT: 0, dmgDirs: [],
  };
  S = {
    ch: chi, C, L, P, Z: [], parts: [], tracers: [], fires: [], clouds: [], throws: [], flashes: [], banners: [], corpses: [],
    time: 0, stats: { kills: 0, specials: 0, shots: 0, hits: 0, dmg: 0 }, totals: loadout.totals || { kills: 0, specials: 0, shots: 0, hits: 0, dmg: 0, time: 0 },
    dir: { active: false, ambient: rr(4, 8), horde: rr(C.horde[0], C.horde[1]), special: rr(C.special[0] * 0.6, C.special[1] * 0.6), queue: 0, queueT: 0 },
    ev: { state: C.finale ? 'reach' : (L.gate ? 'pre' : 'none'), t: 0, spawnT: 0, jugs: 0 },
    flow: new Uint16Array(L.GW * L.GH), q: new Int32Array(L.GW * L.GH), flowT: 0,
    shake: 0, boss: null, beatT: 0, heartT: 0, creepT: rr(18, 30), blackout: 0, flick: 0, splats: [], growlT: 0, subs: [], notes: 0, noteShow: null, notesGot: [], bossState: 'none', globs: [], prompt: null, boat: 0, hitMark: null, lampT: 0,
  };
  // aim the camera down the first corridor
  if (L.startRoom) {
    const r = L.startRoom, f = S.flow; computeFlow();
    let best = null;
    for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) if (!inRect(r, x, y) && gridAt(L, x, y) === 0) best = best || { x, y };
    if (best) P.ang = Math.atan2((best.y + 0.5) * T - P.y, (best.x + 0.5) * T - P.x);
  }
  // the roster: every zombie the map starts with gets an id, so kills can be remembered and checkpoints can restock
  S.roster = []; S.killed = new Set();
  const place = (z, x, y, pose) => { z.pid = S.roster.length; S.roster.push({ type: z.type, x, y, pose: z.pose || null }); };
  L.idle.forEach(s => { const z = spawnZombie(s.type, s.x, s.y, s.type === 'nest'); if (s.pose && COMMONS.has(z.type) && z.type !== 'crawler') z.pose = s.pose; if (s.ev) { z.ev = s.ev; s.ev.nest = z; } else if (z.type !== 'nest') place(z, s.x, s.y); });
  if (!D.respawn && L.rooms && L.rooms.length) { // no director: the chapter's special infected are placed once, up front (same spots for a saved run)
    const R = mulberry((C.runSeed || 0) * 7 + 911);
    L.rooms.forEach((r, i) => {
      if (r.safe || i < 1 || i >= L.rooms.length - 2 || R() > 0.45) return;
      const type = C.specials[R() * C.specials.length | 0];
      for (let k = 0; k < 30; k++) { const tx = r.x + 1 + (R() * (r.w - 2) | 0), ty = r.y + 1 + (R() * (r.h - 2) | 0); if (gridAt(L, tx, ty) === 0) { const x = (tx + 0.5) * T, y = (ty + 0.5) * T; place(spawnZombie(type, x, y, false, true), x, y); break; } }
    });
  }
  S.cp = { room: 0, x: P.x, y: P.y, ang: P.ang, snap: snapPlayer(P) };
  if (mid && L.rooms && L.rooms[mid.room]) applyResume(mid);
  computeFlow();
  buildScene();
  radio(STORY[chi].start);
  banner(C.name.toUpperCase(), C.finale ? 'Finale' : 'Chapter ' + (chi + 1), 4);
  S.showKeys = store.get('keys', true);
  if (!store.get('tutorial2', false)) { S.tips = (chi === 0 ? TIPS : TIPS.slice(2)).map(text => ({ text, t: 6 })); S.tipDelay = 4.5; store.set('tutorial2', true); }
}
// ---------------------------------------------------------------- helpers
function solidAt(tx, ty) { const g = gridAt(S.L, tx, ty); return g !== 0; }
function blockedAt(x, y, r) {
  const x0 = (x - r) / T | 0, x1 = (x + r) / T | 0, y0 = (y - r) / T | 0, y1 = (y + r) / T | 0;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (!solidAt(tx, ty)) continue;
    const cx = clamp(x, tx * T, tx * T + T), cy = clamp(y, ty * T, ty * T + T);
    if ((x - cx) * (x - cx) + (y - cy) * (y - cy) < r * r) return true;
  }
  return false;
}
function moveCircle(e, dx, dy) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (e.r * 0.5)));
  let hit = false;
  for (let i = 0; i < steps; i++) {
    const nx = e.x + dx / steps; if (!blockedAt(nx, e.y, e.r)) e.x = nx; else hit = true;
    const ny = e.y + dy / steps; if (!blockedAt(e.x, ny, e.r)) e.y = ny; else hit = true;
  }
  return hit;
}
const blocksSight = g => g === 1 || g === 2 || g === 255;
function los(x0, y0, x1, y1) {
  const d = hyp(x1 - x0, y1 - y0), n = Math.ceil(d / 12);
  for (let i = 1; i < n; i++) { const t = i / n; if (blocksSight(gridAt(S.L, (x0 + (x1 - x0) * t) / T | 0, (y0 + (y1 - y0) * t) / T | 0))) return false; }
  return true;
}
function computeFlow() {
  const L = S.L, f = S.flow, q = S.q, GW = L.GW;
  f.fill(65535);
  const sx = S.P.x / T | 0, sy = S.P.y / T | 0, s = sy * GW + sx;
  let h = 0, t = 0; f[s] = 0; q[t++] = s;
  while (h < t) {
    const c = q[h++], d = f[c] + 1, cx = c % GW, cy = c / GW | 0;
    if (cx > 0 && L.grid[c - 1] === 0 && f[c - 1] === 65535) { f[c - 1] = d; q[t++] = c - 1; }
    if (cx < GW - 1 && L.grid[c + 1] === 0 && f[c + 1] === 65535) { f[c + 1] = d; q[t++] = c + 1; }
    if (cy > 0 && L.grid[c - GW] === 0 && f[c - GW] === 65535) { f[c - GW] = d; q[t++] = c - GW; }
    if (cy < L.GH - 1 && L.grid[c + GW] === 0 && f[c + GW] === 65535) { f[c + GW] = d; q[t++] = c + GW; }
  }
}
function inRoomPx(r, x, y) { return r && inRect(r, x / T | 0, y / T | 0); }
function banner(text, sub = '', dur = 2.6, col = '#e9e3d6') { S.banners.push({ text, sub, t: dur, dur, col }); if (S.banners.length > 3) S.banners.shift(); }
function noise(x, y, r) { for (const z of S.Z) if (z.state === 'idle' && hyp(z.x - x, z.y - y) < r) z.state = 'chase'; }
function addDecal(k, x, y, r) { addDecalMesh(k, x, y, r); }
function blood(x, y, n, dx = 0, dy = 0, h = 1.2) {
  for (let i = 0; i < n; i++) S.parts.push({ x, y, h: h + rr(-0.15, 0.15), vx: dx * rr(60, 260) + rr(-90, 90), vy: dy * rr(60, 260) + rr(-90, 90), vh: rr(0, 3), t: rr(0.35, 0.8), col: 0x8a1a14, blood: true });
  if (S.parts.length > 900) S.parts.splice(0, S.parts.length - 900);
}
function curW() { const P = S.P; if (P.weapon === 'melee') return KATANA; return P.weapon === 'primary' && P.primary ? WEAPONS[P.primary.type] : WEAPONS[P.side || 'pistol']; }
function magOf(w) { return w.proj ? w.mag : Math.round(w.mag * ((S && S.P && S.P.magMul) || 1)); }
function curMag() { const P = S.P; if (P.weapon === 'melee') return 1; return P.weapon === 'primary' && P.primary ? P.primary.mag : P.pistolMag; }

// ---------------------------------------------------------------- spawning & director
function spawnZombie(type, x, y, chase, quiet) {
  if (type === 'common') type = rollVariant();
  const t = ZT[type];
  const z = { type, x, y, r: t.r, hp: t.hp * D.hp, maxHp: t.hp * D.hp, speed: rr(t.sp[0], t.sp[1]), state: chase ? 'chase' : 'idle', atk: 0, stun: 0,
    ang: rr(0, TAU), anim: rr(0, 10), col: pick(t.col), cd: rr(2, 4), t: rr(0, 0.4), flash: 0, wander: 0, wx: 0, wy: 0, vx: 0, vy: 0, kbx: 0, kby: 0, sub: 'move', subT: 0, see: false, shake: 0 };
  S.Z.push(z);
  if (type === 'juggernaut' && !quiet) { if (!S.boss || S.boss.dead || !S.boss.boss) S.boss = z; SFX.roar(); banner('A JUGGERNAUT IS NEAR', 'Keep moving. Fire hurts it.', 3.5, '#ff8a6a'); S.shake = 10; }
  return z;
}
function findSpawn(minT = 13, maxT = 34) {
  const L = S.L, P = S.P;
  let fallback = null;
  for (let i = 0; i < 90; i++) {
    const idx = L.floorTiles[Math.random() * L.floorTiles.length | 0];
    const fd = S.flow[idx]; if (fd < minT || fd > maxT) continue;
    const x = (idx % L.GW + 0.5) * T, y = ((idx / L.GW | 0) + 0.5) * T;
    if (hyp(x - P.x, y - P.y) < 480) continue;
    if (los(P.x, P.y, x, y)) { fallback = fallback || { x, y }; continue; }
    return { x, y };
  }
  return fallback;
}
function spawnAt(type, chase, minT, maxT) { const p = findSpawn(minT, maxT); if (p) return spawnZombie(type, p.x, p.y, chase); return null; }
function startHorde(n, quiet) { S.dir.queue += n; if (!quiet) { SFX.horde(); banner('HERE THEY COME', 'Horde incoming', 2.6, '#ff8a6a'); } }
const specialsAlive = () => S.Z.reduce((n, z) => n + (!isCommon(z) && z.type !== 'juggernaut' && z.type !== 'nest' ? 1 : 0), 0);

function creepEvent() {
  const P = S.P, r = Math.random();
  if (r < 0.35 && D.respawn) {
    // ambush from behind
    const n = Math.random() < 0.5 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 20; k++) {
        const a = P.ang + Math.PI + rr(-0.7, 0.7), d = rr(190, 320), x = P.x + Math.cos(a) * d, y = P.y + Math.sin(a) * d;
        if (gridAt(S.L, x / T | 0, y / T | 0) !== 0 || !los(P.x, P.y, x, y) || blockedAt(x, y, 14)) continue;
        const z = spawnZombie('common', x, y, true); z.ambush = true; z.speed = 215; break;
      }
    }
    SFX.whisper();
  } else if (r < 0.35) SFX.whisper();
  else if (r < 0.6) { S.blackout = rr(2.5, 4); S.flick = S.blackout; SFX.flicker(); }
  else if (r < 0.8) SFX.distantScream();
  else SFX.clang();
}
function updateDirector(dt) {
  const d = S.dir, L = S.L, P = S.P, C = S.C;
  const cap = Math.round(50 * D.spawn);
  // scripted waves (boss calls, alarms, the finale) are one-off: they drain on every difficulty
  if (d.queue > 0) { d.queueT -= dt; if (d.queueT <= 0) { d.queueT = 0.16; d.queue--; if (S.Z.length < cap + 30) spawnAt('common', true, 10, 30); } }
  if (!d.active) { if (!L.startRoom || !inRoomPx(L.startRoom, P.x, P.y)) d.active = true; else return; }
  if (L.endRoom && inRoomPx(L.endRoom, P.x, P.y)) return;
  if (!D.respawn) { S.creepT -= dt; if (S.creepT <= 0) { S.creepT = rr(22, 42); creepEvent(); } return; } // Story/Survivor: only scares, no new zombies
  d.ambient -= dt;
  if (d.ambient <= 0) {
    d.ambient = rr(C.ambient[0], C.ambient[1]) / D.spawn;
    if (S.Z.length < cap) { const n = 1 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) spawnAt('common', Math.random() < 0.5); }
  }
  const finaleCalm = C.finale && S.ev.state === 'reach';
  S.creepT -= dt;
  if (S.creepT <= 0) { S.creepT = rr(22, 42); creepEvent(); }
  d.horde -= dt;
  if (d.horde <= 0) { d.horde = rr(C.horde[0], C.horde[1]); if (!finaleCalm) startHorde(Math.round(16 * D.spawn)); }
  d.special -= dt;
  if (d.special <= 0) { d.special = rr(C.special[0], C.special[1]) / D.spawn; if (specialsAlive() < 2) spawnAt(pick(C.specials), true); }
}

function radio(lines) { if (lines) lines.forEach(l => S.subs.push({ who: l[0], text: l[1], t: l[2] || Math.max(3.8, l[1].length * 0.065) })); }
function spawnNear(z, type, n) {
  for (let i = 0; i < n; i++) for (let k = 0; k < 14; k++) {
    const a = rr(0, TAU), d = rr(z.r + 30, z.r + 120), x = z.x + Math.cos(a) * d, y = z.y + Math.sin(a) * d;
    if (!blockedAt(x, y, 15)) { spawnZombie(type, x, y, true); break; }
  }
}
function spawnBoss(id, x, y) {
  const b = BOSSES[id];
  const z = spawnZombie(b.base, x, y, true, true);
  z.boss = b; z.hp = z.maxHp = b.hp * D.hp; z.r = b.r; z.sc = b.sc; z.speed = b.speed; z.cd = 2.5;
  S.boss = z; S.bossState = 'active';
  SFX.stinger(); SFX.roar(); S.shake = 12; S.flick = 1.2;
  S.banners.length = 0; banner(b.name, b.title, 4.5, '#ff6a4a');
  radio(STORY[S.ch].bossLines);
  return z;
}
function bossDown(z) {
  const L = S.L;
  if (S.boss === z) S.boss = null;
  S.bossState = 'dead';
  banner(z.boss.name + ' IS DOWN', S.C.finale ? '' : 'The way to the safe house is open', 3.5, '#7dffb0');
  SFX.roar(); SFX.gate(); S.shake = 10;
  if (L.bossGate) { L.bossGate.tiles.forEach(i => L.grid[i] = 0); computeFlow(); }
  radio(STORY[S.ch].bossDown);
  if (S.C.finale) { S.ev.state = 'escape'; SFX.horn(); startHorde(Math.round(12 * D.spawn), true); }
}
const BOSS_AI = {
  foreman(z, d, dx, dy, dt) {
    const v = ZBEHAVE.juggernaut(z, d, dx, dy, dt);
    if (z.sub === 'move' && z.cd > 2.4) z.cd = 2.4;
    if (!z.rage && z.hp < z.maxHp * 0.5) { z.rage = true; z.speed *= 1.25; startHorde(Math.round(10 * D.spawn)); SFX.roar(); banner('THE FOREMAN IS ENRAGED', 'He called the horde', 2.2, '#ff6a4a'); }
    return v;
  },
  alpha(z, d, dx, dy, dt) {
    const v = ZBEHAVE.juggernaut(z, d, dx, dy, dt);
    if (z.sub === 'move' && z.cd > 2) z.cd = 2;
    if (!z.ph1 && z.hp < z.maxHp * 0.66) { z.ph1 = true; startHorde(Math.round(12 * D.spawn)); spawnNear(z, 'leaper', 1); SFX.roar(); banner('THE ALPHA CALLS THE HORDE', '', 2.2, '#ff6a4a'); }
    if (!z.ph2 && z.hp < z.maxHp * 0.33) { z.ph2 = true; z.speed *= 1.25; startHorde(Math.round(12 * D.spawn)); spawnNear(z, 'sporeback', 1); SFX.roar(); banner('THE ALPHA IS ENRAGED', '', 2.2, '#ff6a4a'); }
    return v;
  },
  ringmaster(z, d, dx, dy, dt) {
    const was = z.sub;
    const v = ZBEHAVE.howler(z, d, dx, dy, dt);
    if (was === 'scream' && z.sub === 'move') { z.cd = rr(9, 12); spawnNear(z, 'leaper', 1); }
    return v;
  },
  mother(z, d, dx, dy, dt) {
    const P = S.P;
    z.glob = (z.glob == null ? 2 : z.glob) - dt; z.brood = (z.brood == null ? 7 : z.brood) - dt;
    if (z.glob <= 0 && z.see && d < 780) { z.glob = rr(2.6, 3.8) / Math.sqrt(D.spawn); S.globs.push({ x0: z.x, y0: z.y, x1: P.x + rr(-50, 50), y1: P.y + rr(-50, 50), t: 0, dur: 0.6 + d / 900 }); SFX.spit(); }
    if (z.brood <= 0) { z.brood = 13; spawnNear(z, 'common', 3); if (Math.random() < 0.5) spawnNear(z, 'sporeback', 1); SFX.groan(0.45); banner('THE MOTHER IS BIRTHING', '', 1.6, '#c9cf5a'); }
    if (d < 140 && z.cd <= 0) { z.cd = 4; S.clouds.push({ x: z.x, y: z.y, r: 110, t: 4, dur: 4 }); SFX.burst(); }
    if (d < z.r + P.r + 12) { if (z.atk <= 0) { z.atk = 1.2; hitPlayer(22, z.x, z.y, 80); } return { vx: 0, vy: 0 }; }
    const t = steerTarget(z); if (!t) return null;
    return desire(z, t.x, t.y, z.speed);
  },
};
function spawnInRoom(r, n, type) {
  const P = S.P;
  for (let i = 0; i < n; i++) for (let k = 0; k < 20; k++) {
    const tx = r.x + Math.floor(Math.random() * r.w), ty = r.y + Math.floor(Math.random() * r.h), x = (tx + 0.5) * T, y = (ty + 0.5) * T;
    if (gridAt(S.L, tx, ty) !== 0 || hyp(x - P.x, y - P.y) < 220 || blockedAt(x, y, 14)) continue;
    spawnZombie(type || 'common', x, y, true); break;
  }
}
function openLock(e, title, sub) {
  if (e.state === 'open') return;
  e.state = 'open';
  (e.kind === 'trap' ? e.closed || [] : e.tiles).forEach(i => { if (S.L.grid[i] === 4) S.L.grid[i] = 0; });
  e.dirty = true; computeFlow(); SFX.gate(); banner(title, sub || '', 2.6, '#7dffb0');
}
function updateRoomEvent(e, dt) {
  const L = S.L, P = S.P, r = L.rooms[e.k], tx = P.x / T | 0, ty = P.y / T | 0, inside = inRect(r, tx, ty);
  if (inside && !e.seen) {
    e.seen = true;
    if (e.kind === 'nest') { banner('A NEST BLOCKS THE WAY', 'Destroy it. Fire works best.', 3, '#ff8a6a'); SFX.stinger(); }
    if (e.kind === 'fuse') banner('THE SHUTTER IS DEAD', 'Find a fuse nearby', 2.6, '#ffd76f');
    if (e.kind === 'hold') banner('A LOCKED SHUTTER', 'Its motor panel still has power', 2.6, '#ffd76f');
  }
  if (e.kind === 'fuse' && e.state === 'idle' && e.panel && hyp(e.panel.x - P.x, e.panel.y - P.y) < 80) {
    if (!P.fuse) S.prompt = S.prompt || 'The panel needs a fuse';
    else { S.prompt = 'E  ·  Fit the fuse'; if (pressed.e) { P.fuse = false; e.state = 'active'; e.t = 5; SFX.alarm(3); noise(P.x, P.y, 2500); startHorde(Math.round(9 * D.spawn)); banner('THE SHUTTER IS GRINDING OPEN', 'The noise is drawing them in', 2.6, '#ffd76f'); } }
  }
  if (e.kind === 'hold' && e.state === 'idle' && e.panel && hyp(e.panel.x - P.x, e.panel.y - P.y) < 80) {
    S.prompt = 'E  ·  Start the shutter motor';
    if (pressed.e) { e.state = 'active'; e.t = e.total = 28 * D.hold; e.spawnT = 1; SFX.alarm(5); noise(P.x, P.y, 3000); banner('THE MOTOR IS SCREAMING', 'Hold out until the shutter is up', 2.8, '#ffd76f'); }
  }
  if ((e.kind === 'fuse' || e.kind === 'hold') && e.state === 'active') {
    e.t -= dt; e.spawnT = (e.spawnT || 0) - dt;
    if (e.kind === 'hold' && e.spawnT <= 0) { e.spawnT = 1.7 / D.spawn; if (S.Z.length < 65) { spawnAt('common', true, 6, 26); if (Math.random() < 0.5) spawnAt('common', true, 6, 26); } if (Math.random() < 0.08 && specialsAlive() < 2) spawnAt(pick(S.C.specials), true, 8, 26); }
    if (e.t <= 0) openLock(e, 'THE SHUTTER IS UP', 'Keep moving');
  }
  if (e.kind === 'trap') {
    if (e.state === 'idle' && inside && tx >= r.x + 3 && !S.boss) {
      e.closed = []; e.inTiles.concat(e.outTiles).forEach(i => { if (L.grid[i] === 0) { L.grid[i] = 4; e.closed.push(i); } });
      e.state = 'active'; e.t = 24 * D.hold; e.spawnT = 1.2; e.dirty = true; computeFlow();
      SFX.gate(); SFX.stinger(); S.shake = 8; banner("IT'S A TRAP", 'Survive until the doors unlock', 3, '#ff6a4a');
    } else if (e.state === 'active') {
      e.t -= dt; e.spawnT -= dt;
      if (e.spawnT <= 0) { e.spawnT = 1.8 / D.spawn; if (S.Z.length < 60) spawnInRoom(r, 2, Math.random() < 0.2 ? 'runner' : 'common'); if (Math.random() < 0.1) spawnInRoom(r, 1, pick(['leaper', 'riot', 'firebug'])); }
      if (e.t <= 0) openLock(e, 'THE DOORS UNLOCK', 'Get out of there');
    }
  }
  if (e.kind === 'blackout' && e.state === 'idle' && inside && tx >= r.x + 2) {
    e.state = 'done';
    L.lights.forEach(l => { if (inRoomPx(r, l.x, l.y)) l.off = true; });
    S.flick = 2.2; S.blackout = 1.2; SFX.flicker(); setTimeout(() => SFX.stinger(), 900);
    banner('THE LIGHTS DIE', '', 2.2, '#ff8a6a');
    setTimeout(() => { if (S && mode === 'play') { spawnInRoom(r, 4, 'runner'); spawnInRoom(r, 2, 'common'); } }, 1400);
  }
}
function curEvent() {
  const L = S.L, P = S.P; if (!L.events) return null;
  // once the player has reached an event it stays the objective until it's done (so walking back for a fuse doesn't flip it)
  const e = L.events.find(e => e.kind !== 'blackout' && e.state !== 'open' && e.state !== 'done' && (e.engaged || P.x >= L.rooms[e.k].x * T - 2 * T) && (e.kind !== 'trap' || e.state === 'active')) || null;
  if (e) e.engaged = true; return e;
}
function updateEvents(dt) {
  const ev = S.ev, L = S.L, P = S.P;
  if (L.events) L.events.forEach(e => updateRoomEvent(e, dt));
  if (!S.C.finale && L.rooms) { // checkpoint each time she reaches a new room (never mid-fight)
    const tx = P.x / T | 0, ty = P.y / T | 0, busy = ev.state === 'hold' || (S.boss && !S.boss.dead) || (L.events || []).some(e => e.state === 'active');
    if (!busy) for (let k = S.cp.room + 1; k < L.rooms.length - 1; k++) if (inRect(L.rooms[k], tx, ty)) { setCheckpoint(k); break; }
  }
  if (L.arena && S.bossState === 'none' && ev.state !== 'pre' && ev.state !== 'hold' && inRoomPx(L.arena, P.x, P.y))
    spawnBoss(S.C.boss, (L.arena.x + L.arena.w - 3) * T, (L.arena.cy + 0.5) * T);
  if (ev.state === 'hold') {
    ev.t -= dt; ev.spawnT -= dt;
    if (ev.spawnT <= 0) { ev.spawnT = 1.4 / D.spawn; if (S.Z.length < 70) { spawnAt('common', true, 8, 28); spawnAt('common', true, 8, 28); } }
    if (ev.t <= 0) {
      ev.state = 'open';
      L.gate.tiles.forEach(i => L.grid[i] = 0);
      SFX.gate(); banner('THE GATE IS OPEN', 'Run for the safe house', 3, '#7dffb0');
      computeFlow();
    }
  } else if (ev.state === 'defend') {
    ev.t -= dt; ev.spawnT -= dt;
    const total = 150 * D.hold, el = total - ev.t;
    if (ev.spawnT <= 0) { ev.spawnT = rr(1.1, 1.8) / D.spawn; if (S.Z.length < 75) { const n = 2 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) spawnAt('common', true, 8, 30); } }
    if (ev.jugs === 0 && el > total * 0.3) { ev.jugs = 1; spawnAt('juggernaut', true, 12, 40); }
    if (ev.jugs === 1 && el > total * 0.75 && diffKey !== 'easy') { ev.jugs = 2; spawnAt('juggernaut', true, 12, 40); }
    if (ev.t <= 0) {
      ev.state = 'arrive'; SFX.horn(); radio(STORY[3].arriveLines);
      spawnBoss('alpha', (L.dock.x + 3) * T, (L.dock.y - 5) * T);
    }
  } else if (ev.state === 'arrive') {
    S.boat = Math.min(1, S.boat + dt * 0.4);
    ev.spawnT -= dt;
    if (ev.spawnT <= 0) { ev.spawnT = 2.6 / D.spawn; if (S.Z.length < 50) spawnAt('common', true, 8, 30); }
  } else if (ev.state === 'escape') {
    S.boat = Math.min(1, S.boat + dt * 0.5);
    if (inRect(L.escape, P.x / T | 0, P.y / T | 0)) victory();
  }
}


// ---------------------------------------------------------------- player
function hitPlayer(dmg, sx, sy, kb = 0) {
  const P = S.P; dmg *= D.dmg;
  P.hp -= dmg; S.stats.dmg += dmg; P.hurt = Math.min(1, P.hurt + 0.3 + dmg / 40);
  if (dmg > 4 && S.splats.length < 8) for (let i = 0; i < Math.min(3, 1 + dmg / 8); i++) S.splats.push({ x: rr(0.05, 0.95), y: rr(0.05, 0.95), r: rr(40, 120), t: 2.5, seed: Math.random() * 1000 });
  if (S.splats.length > 8) S.splats.splice(0, S.splats.length - 8);
  if (dmg > 2) { SFX.hurt(); S.shake = Math.max(S.shake, Math.min(6, dmg / 3)); }
  if (sx != null) {
    const a = Math.atan2(sy - P.y, sx - P.x);
    const ex = P.dmgDirs.find(d => Math.abs(angDiff(d.a, a)) < 0.3);
    if (ex) ex.t = 1; else P.dmgDirs.push({ a, t: 1 });
    if (kb) { moveCircle(P, -Math.cos(a) * kb, -Math.sin(a) * kb); S.shake = Math.max(S.shake, kb / 12); }
  }
  if (P.hp <= 0) die();
}
function switchWeapon(w) {
  const P = S.P; if (w === 'primary' && !P.primary) return; if (P.weapon === w) return;
  P.weapon = w; P.reloadT = 0; P.fireCd = 0.3; P.swapT = 0.3; SFX.click();
}
function startReload() {
  const P = S.P, w = curW();
  if (P.weapon === 'melee' || P.reloadT > 0 || P.healT > 0) return;
  if (P.weapon === 'primary') { if (P.primary.mag >= magOf(w) || P.primary.reserve <= 0) return; }
  else if (P.pistolMag >= magOf(w)) return;
  P.reloadT = w.reload; SFX.reload();
}
function finishReload() {
  const P = S.P, w = curW(); if (P.weapon === 'melee') return;
  if (P.weapon === 'primary') { const need = Math.min(magOf(w) - P.primary.mag, P.primary.reserve); P.primary.mag += need; P.primary.reserve -= need; }
  else P.pistolMag = magOf(w);
}
// katana: one wide, quiet slash that cuts everything in front of you (armor doesn't help them)
function slash() {
  const P = S.P, w = KATANA; P.fireCd = w.rate; P.swing = (P.swing || 0) + 1; SFX.swish();
  let hits = 0, kills = 0;
  for (const z of S.Z.slice()) {
    if (z.dead) continue;
    const d = hyp(z.x - P.x, z.y - P.y); if (d > w.reach + z.r) continue;
    const a = Math.atan2(z.y - P.y, z.x - P.x); if (Math.abs(angDiff(P.ang, a)) > w.arc) continue;
    if (!los(P.x, P.y, z.x, z.y)) continue;
    damageZombie(z, w.dmg * (P.dmgMul || 1) * (z.boss ? 0.7 : 1), Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.6, 1.2);
    hits++; if (z.dead) kills++;
  }
  if (hits) { SFX.slice(); S.shake = Math.max(S.shake, 2.5); S.hitMark = { t: 0.18, kill: kills > 0, head: false }; for (let i = 0; i < hits; i++) S.splats.length < 6 && Math.random() < 0.35 && S.splats.push({ x: rr(0.2, 0.8), y: rr(0.2, 0.8), r: rr(30, 70), t: 2.5, seed: Math.random() * 1e5 | 0 }); }
  noise(P.x, P.y, 120);
}
function fire() {
  const P = S.P, w = curW();
  if (w.melee) return slash();
  const spread = w.spread * (P.moving ? 1.35 : 1) * (P.sprint ? 1.4 : 1);
  let res = { hit: false, kill: false, head: false };
  if (w.proj) launchFlare(P, w);
  else for (let i = 0; i < w.pellets; i++) {
    const r = hitscan(P.x, P.y, P.ang + rr(-spread, spread), P.pitch + rr(-spread, spread) * 0.7, w);
    res.hit = res.hit || r.hit; res.kill = res.kill || r.kill; res.head = res.head || r.head;
  }
  if (P.weapon === 'primary') P.primary.mag--; else P.pistolMag--;
  P.fireCd = w.rate; P.kick = 1;
  S.stats.shots++; if (res.hit) { S.stats.hits++; S.hitMark = { t: 0.18, kill: res.kill, head: res.head }; }
  SFX.shot(w.snd);
  S.flashes.push({ t: 0.06 });
  S.shake = Math.max(S.shake, w.kick * 0.5);
  P.pitch = Math.min(1.35, P.pitch + w.kick * 0.004);
  noise(P.x, P.y, 650);
}
function launchFlare(P, w) {
  const fx = Math.cos(P.ang), fy = Math.sin(P.ang), tp = Math.tan(P.pitch);
  let land = w.range; if (tp < -0.02) land = Math.min(land, EYE / -tp * T);
  land = Math.max(60, land);
  for (let d = 16; d < land; d += 8) {
    const x = P.x + fx * d, y = P.y + fy * d, g = gridAt(S.L, x / T | 0, y / T | 0);
    if (g === 1 || g === 4 || g === 255 || (g === 2 && EYE + tp * d * K < S.L.ph[(y / T | 0) * S.L.GW + (x / T | 0)] / 10)) { land = Math.max(16, d - 10); break; }
    if (S.Z.some(z => !z.dead && hyp(z.x - x, z.y - y) < z.r + 6)) { land = d; break; }
  }
  S.throws.push({ kind: 'nade', x0: P.x + fx * 20, y0: P.y + fy * 20, x1: P.x + fx * land, y1: P.y + fy * land, t: 0, dur: 0.08 + land / 1500, h0: EYE - 0.15, h1: clamp(EYE + tp * land * K, 0.1, 3) });
}
function explode(x, y) {
  SFX.boom(); S.shake = Math.max(S.shake, 12); noise(x, y, 900);
  addDecal('scorch', x, y, 80);
  for (let i = 0; i < 40; i++) S.parts.push({ x, y, h: rr(0.2, 1.2), vx: rr(-320, 320), vy: rr(-320, 320), vh: rr(1, 6), t: rr(0.3, 0.9), col: pick([0xffb03a, 0xff7a2a, 0xffe08a, 0x553322]), ember: true });
  S.flashes.push({ t: 0.12 });
  const RAD = 150;
  for (const z of S.Z.slice()) {
    if (z.dead) continue;
    const d = hyp(z.x - x, z.y - y); if (d > RAD + z.r) continue;
    const k = 1 - Math.max(0, d - z.r) / RAD * 0.6, a = Math.atan2(z.y - y, z.x - x);
    damageZombie(z, 160 * k * (S.P.dmgMul || 1) * (z.boss ? 0.8 : 1), Math.cos(a), Math.sin(a), 1.6, 1);
  }
  const pd = hyp(S.P.x - x, S.P.y - y); if (pd < 110) hitPlayer(22 * (1 - pd / 110), x, y);
}
// 3D hitscan: the logic world is a 2D plane, height is solved per hit with the aim pitch
function hitscan(x, y, ang, pitch, w) {
  const dx = Math.cos(ang), dy = Math.sin(ang), tp_ = Math.tan(pitch);
  const hAt = d => EYE + tp_ * d * K; // bullet height (m) at planar distance d (px)
  let wd = w.range;
  if (tp_ < -0.001) wd = Math.min(wd, EYE / -tp_ * T); // hits the floor
  for (let d = 10; d < wd; d += 6) {
    const tx = (x + dx * d) / T | 0, ty = (y + dy * d) / T | 0, g = gridAt(S.L, tx, ty);
    if (g === 1 || g === 4 || g === 255) { wd = d; break; }
    if (g === 2 && hAt(d) < S.L.ph[ty * S.L.GW + tx] / 10) { wd = d; break; }
  }
  if (hAt(wd) > WALL_H + 0.5 && !S.C.ceiling) { /* shot into the sky */ }
  const hits = [];
  for (const z of S.Z) {
    if (z.dead) continue;
    const ox = z.x - x, oy = z.y - y, tp = ox * dx + oy * dy; if (tp < 0 || tp > wd + z.r) continue;
    const p2 = ox * ox + oy * oy - tp * tp, rr2 = z.r * z.r; if (p2 > rr2) continue;
    const th = Math.max(0, tp - Math.sqrt(rr2 - p2)); if (th > wd) continue;
    const zh = zombieHeight(z), h = hAt(tp), base = z.lift || 0;
    if (h > zh + base + 0.05 || h < base - 0.05) continue;
    hits.push({ z, t: th, head: h > base + zh * 0.8 });
  }
  hits.sort((a, b) => a.t - b.t);
  let end = wd, n = 0, kill = false, head = false;
  for (const h of hits) {
    if (n >= w.pierce) break;
    const fall = w.pellets > 1 ? (h.t < 180 ? 1 : Math.max(0.25, 1 - (h.t - 180) / 380)) : 1;
    const mult = h.head ? (h.z.type === 'juggernaut' ? 1.4 : 3) : (h.z.type === 'riot' ? 0.35 : 1);
    if (h.z.type === 'riot' && !h.head && !S.armorT) { S.armorT = 1; SFX.click(); }
    damageZombie(h.z, w.dmg * (S.P.dmgMul || 1) * fall * mult, dx, dy, w.pellets > 1 ? 0.6 : 1, hAt(h.t));
    if (h.z.dead) kill = true; if (h.head) head = true;
    n++; end = h.t;
  }
  const eh = hAt(end);
  if (n === 0) for (let i = 0; i < 4; i++) S.parts.push({ x: x + dx * (end - 4), y: y + dy * (end - 4), h: clamp(eh, 0.02, WALL_H), vx: rr(-120, 120) - dx * 80, vy: rr(-120, 120) - dy * 80, vh: rr(0, 3), t: 0.18, col: 0xffcf70 });
  S.tracers.push({ x1: x + dx * end, y1: y + dy * end, h1: clamp(eh, 0, 6), t: 0.06 });
  return { hit: n > 0, kill, head };
}
function zombieHeight(z) { const t = ZT[z.type], k = z.sc ? z.sc / t.sc : 1; return (z.type === 'leaper' && z.sub === 'crouch' ? 0.9 : t.h) * k; }
function damageZombie(z, dmg, dx = 0, dy = 0, kbm = 1, hh = 1.3) {
  if (z.dead) return;
  z.hp -= dmg; z.flash = 0.08;
  if (z.state === 'idle') z.state = 'chase';
  if (dx || dy) {
    const kb = z.type === 'juggernaut' || z.boss || z.type === 'nest' ? 0 : (isCommon(z) ? (z.type === 'riot' ? 3 : 9) : 4) * kbm;
    z.kbx += dx * dmg * kb; z.kby += dy * dmg * kb;
    blood(z.x, z.y, 4, dx, dy, hh);
    SFX.hit();
  }
  if (z.type === 'leaper' && z.sub === 'crouch' && dmg > 10) { z.sub = 'move'; z.cd = 1.5; z.stun = 0.4; }
  if (z.hp <= 0) killZombie(z, dx, dy);
}
function killZombie(z, dx = 0, dy = 0) {
  z.dead = true; S.corpses.push(z); if (z.pid != null && S.killed) S.killed.add(z.pid);
  S.stats.kills++;
  if (!isCommon(z)) S.stats.specials++;
  dropLoot(z);
  blood(z.x, z.y, z.type === 'juggernaut' ? 40 : 14, dx, dy, 1.2);
  addDecal('pool', z.x + rr(-6, 6), z.y + rr(-6, 6), z.r * rr(1.3, 2));
  z.fallA = Math.atan2(dy, dx);
  if (S.P.pinnedBy === z) { S.P.pinnedBy = null; S.P.mash = 0; }
  if (z.type === 'firebug') { S.fires.push({ x: z.x, y: z.y, r: 75, t: 4, dur: 4 }); addDecal('scorch', z.x, z.y, 70); SFX.fire(); }
  if (z.type === 'sporeback') { S.clouds.push({ x: z.x, y: z.y, r: 115, t: 6, dur: 6 }); SFX.burst(); }
  if (z.ev && z.type === 'nest') { openLock(z.ev, 'THE NEST IS DEAD', 'The way is clear'); SFX.roar(); }
  if (z.boss) bossDown(z);
  else if (z.type === 'juggernaut') { if (S.boss === z) S.boss = null; banner('JUGGERNAUT DOWN', '', 2.5, '#7dffb0'); SFX.roar(); }
  if (z.type === 'leaper' || z.type === 'howler') SFX.thud();
}

const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
function dropCoin(x, y, v) {
  if (S.L.pickups.reduce((n, p) => n + (p.type === 'coin' ? 1 : 0), 0) > 60) return;
  const a = rr(0, TAU), r = rr(4, 22), p = { type: 'coin', v, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
  if (blockedAt(p.x, p.y, 4)) { p.x = x; p.y = y; }
  S.L.pickups.push(p); if (R3.scene) refreshPickup(p);
}
function dropLoot(z) {
  if (z.boss) { for (let i = 0; i < 8; i++) dropCoin(z.x, z.y, 15); dropItem(z.x + 20, z.y, 'medkit'); return; }
  if (z.type === 'juggernaut') { for (let i = 0; i < 4; i++) dropCoin(z.x, z.y, 15); return; }
  if (isCommon(z)) { if (Math.random() < (z.type === 'riot' ? 0.9 : 0.35)) dropCoin(z.x, z.y, rint(1, 3) + (z.type === 'riot' ? 3 : 0)); return; }
  dropCoin(z.x, z.y, rint(12, 20));
  if (Math.random() < 0.12) dropItem(z.x, z.y, Math.random() < 0.6 ? 'bandage' : 'adrenaline');
}
function dropItem(x, y, type) { const p = { type, x, y }; if (blockedAt(x, y, 4)) { p.x = S.P.x; p.y = S.P.y; } S.L.pickups.push(p); if (R3.scene) refreshPickup(p); }
function heal(P, n) { P.hp = Math.min(P.maxHp, P.hp + n); }
function updatePlayer(dt) {
  const P = S.P;
  P.hurt = Math.max(0, P.hurt - dt * 1.2);
  P.fireCd -= dt; P.shoveCd -= dt; P.shoveAnim -= dt; P.throwCd -= dt; P.swapT -= dt; P.kick = Math.max(0, P.kick - dt * 9);
  P.dmgDirs.forEach(d => d.t -= dt * 0.9); P.dmgDirs = P.dmgDirs.filter(d => d.t > 0);
  if (S.hitMark) { S.hitMark.t -= dt; if (S.hitMark.t <= 0) S.hitMark = null; }
  if (P.pinnedBy) {
    const z = P.pinnedBy;
    const a = Math.atan2(z.y - P.y, z.x - P.x);
    P.ang += angDiff(P.ang, a) * Math.min(1, dt * 8);
    P.pitch += (-0.55 - P.pitch) * Math.min(1, dt * 6);
    if (pressed[' ']) { P.mash++; SFX.thud(); S.shake = 3; }
    if (pressed.shove || pressed.v) P.mash += 1;
    if (P.mash >= D.mash) {
      P.pinnedBy = null; P.mash = 0;
      z.sub = 'move'; z.stun = 1.6; z.cd = 4.5; z.kbx = Math.cos(a) * 520; z.kby = Math.sin(a) * 520;
      SFX.shove(); S.shake = 6;
    }
    return;
  }
  const fx = Math.cos(P.ang), fy = Math.sin(P.ang);
  let f = ((keys.w || keys.arrowup) ? 1 : 0) - ((keys.s || keys.arrowdown) ? 1 : 0);
  let s = ((keys.d || keys.arrowright) ? 1 : 0) - ((keys.a || keys.arrowleft) ? 1 : 0);
  let mx = fx * f - fy * s, my = fy * f + fx * s;
  const l = hyp(mx, my);
  P.sprint = !!keys.shift && f > 0 && P.healT <= 0 && P.reloadT <= 0;
  let sp = P.sprint ? 285 : 205; if (P.healT > 0) sp = 85; if (P.hp < 25 && P.adrenT <= 0) sp *= 0.85; if (P.adrenT > 0) sp *= 1.3;
  P.moving = l > 0;
  if (l) {
    mx /= l; my /= l;
    const ox = P.x, oy = P.y;
    moveCircle(P, mx * sp * dt, my * sp * dt);
    const moved = hyp(P.x - ox, P.y - oy);
    P.step += moved * K;
    P.stepT -= moved * K;
    if (P.stepT <= 0) { P.stepT = 0.9; SFX.step(); }
  }

  if (pressed['1']) switchWeapon('pistol');
  if (pressed['2']) { if (P.primary) switchWeapon('primary'); else banner('NO MAIN GUN YET', 'Pick one up off the street', 1.4); }
  if (pressed['3']) switchWeapon('melee');
  if (pressed.swap || pressed.tab) { const order = ['pistol', 'primary', 'melee'].filter(k => k !== 'primary' || P.primary), i = order.indexOf(P.weapon); switchWeapon(order[(i + 1) % order.length]); }
  if (pressed.f) { P.lightOff = !P.lightOff; SFX.click(); }
  if (pressed.h) { S.showKeys = !S.showKeys; store.set('keys', S.showKeys); }
  if (pressed.r) startReload();

  P.breathT = (P.breathT || 0) - dt; if ((P.sprint || P.hp < 35) && P.breathT <= 0) { P.breathT = P.hp < 35 ? 1.25 : 0.95; SFX.breath(P.hp < 35); }
  P.adrenT = Math.max(0, P.adrenT - dt); if (S.armorT) S.armorT = Math.max(0, S.armorT - dt);
  if (pressed.x && P.adrenaline > 0 && P.adrenT <= 0) { P.adrenaline--; P.adrenT = 10; heal(P, 20); P.reloadT = Math.min(P.reloadT, 0.3); SFX.inject(); banner('ADRENALINE', 'Faster for 10 seconds', 1.6, '#ffe06a'); }
  if (pressed.q && P.healT <= 0 && P.medkits > 0 && P.hp < P.maxHp) { P.healT = 2.6; P.reloadT = 0; SFX.click(); }
  if (P.healT > 0) {
    P.healT -= dt * (P.adrenT > 0 ? 1.6 : 1);
    if (P.healT <= 0) { P.medkits--; heal(P, Math.max(50, (P.maxHp - P.hp) * 0.8)); SFX.heal(); banner('PATCHED UP', '', 1.4, '#7dffb0'); }
  }
  if (P.reloadT > 0) { P.reloadT -= dt * (P.adrenT > 0 ? 1.4 : 1); if (P.reloadT <= 0) finishReload(); }
  if (mouse.down && P.fireCd <= 0 && P.reloadT <= 0 && P.healT <= 0 && P.swapT <= 0) {
    if (curMag() > 0) fire();
    else { const canRe = P.weapon !== 'primary' || (P.primary && P.primary.reserve > 0); if (canRe) startReload(); else { SFX.dry(); P.fireCd = 0.3; if (P.weapon === 'primary') switchWeapon('pistol'); } }
  }
  if ((pressed.shove || pressed.v) && P.shoveCd <= 0) {
    P.shoveCd = 0.6; P.shoveAnim = 0.25; SFX.shove();
    for (const z of S.Z) {
      const d = hyp(z.x - P.x, z.y - P.y); if (d > 66 + z.r) continue;
      const a = Math.atan2(z.y - P.y, z.x - P.x);
      if (Math.abs(angDiff(P.ang, a)) > 1.0) continue;
      if (z.type === 'juggernaut' || z.boss || z.type === 'nest') { z.stun = Math.max(z.stun, 0.15); continue; }
      z.kbx += Math.cos(a) * 420; z.kby += Math.sin(a) * 420; z.stun = Math.max(z.stun, 0.8); z.state = 'chase';
      if (z.type === 'leaper') { z.sub = 'move'; z.cd = 2; }
      damageZombie(z, 6);
    }
  }
  if (pressed.g && P.firebombs > 0 && P.throwCd <= 0) {
    P.firebombs--; P.throwCd = 0.8;
    const d = clamp(300 + P.pitch * 650, 90, 540);
    let land = d;
    for (let s2 = 12; s2 < d; s2 += 8) { const g = gridAt(S.L, (P.x + fx * s2) / T | 0, (P.y + fy * s2) / T | 0); if (g === 1 || g === 4 || g === 255) { land = Math.max(20, s2 - 16); break; } }
    S.throws.push({ x0: P.x, y0: P.y, x1: P.x + fx * land, y1: P.y + fy * land, t: 0, dur: 0.3 + land / 900 });
  }
  // pickups
  S.prompt = null;
  for (let i = S.L.pickups.length - 1; i >= 0; i--) {
    const p = S.L.pickups[i], d = hyp(p.x - P.x, p.y - P.y);
    if (p.type === 'coin') {
      if (d < 30) { P.coins += p.v; removePickup(i); SFX.coin(); S.coinFlash = 0.4; }
      else if (d < 130) { const k = Math.min(1, dt * (420 + (130 - d) * 6) / d); p.x += (P.x - p.x) * k; p.y += (P.y - p.y) * k; }
      continue;
    }
    if (d > 40) continue;
    if (p.type === 'ammo') {
      if (P.primary && P.primary.reserve < WEAPONS[P.primary.type].max) { P.primary.reserve = WEAPONS[P.primary.type].max; removePickup(i); SFX.pickup(); banner('AMMO RESTOCKED', '', 1.2); }
      else S.prompt = S.prompt || (P.primary ? 'Ammo is full' : 'Find a main gun to use ammo caches');
    } else if (p.type === 'medkit') {
      if (P.medkits < 2) { P.medkits++; removePickup(i); SFX.pickup(); banner('MED KIT', 'Press Q to use', 1.4, '#7dffb0'); }
      else S.prompt = S.prompt || 'You can carry 2 med kits';
    } else if (p.type === 'bandage') {
      if (P.hp < P.maxHp) { heal(P, 20); removePickup(i); SFX.heal(); banner('BANDAGED', '+20 health', 1.2, '#7dffb0'); }
      else S.prompt = S.prompt || 'Health is full';
    } else if (p.type === 'adrenaline') {
      if (P.adrenaline < 2) { P.adrenaline++; removePickup(i); SFX.pickup(); banner('ADRENALINE SHOT', 'Press X to use', 1.4, '#ffe06a'); }
      else S.prompt = S.prompt || 'You can carry 2 adrenaline shots';
    } else if (p.type === 'firebomb') {
      if (P.firebombs < 2) { P.firebombs++; removePickup(i); SFX.pickup(); banner('FIREBOMB', 'Press G to throw', 1.4, '#ffb45a'); }
      else S.prompt = S.prompt || 'You can carry 2 firebombs';
    } else if (p.type === 'fuse') {
      P.fuse = true; removePickup(i); SFX.pickup(); banner('FUSE', 'Take it to the shutter panel', 2, '#ffd76f');
    } else if (p.type === 'keep') {
      removePickup(i); SFX.paper(); SFX.tone(660, 0.5, 'sine', 0.08); SFX.tone(990, 0.6, 'sine', 0.05, 0, 0.12);
      const got = store.get('keeps', []); if (!got.includes(p.ki)) { got.push(p.ki); store.set('keeps', got); }
      S.noteShow = { text: '\u2665 Keepsake ' + (p.ki + 1) + '\n\n' + KEEPS[p.ki] + (FROM ? '\n\n- ' + FROM : ''), t: 11, keep: true };
      banner('KEEPSAKE FOUND', got.length + ' of ' + KEEPS.length + ' · reread them from the menu', 2.2, '#ff9ab8');
    } else if (p.type === 'pinned') {
      removePickup(i); SFX.paper();
      S.noteShow = { text: 'Pinned by the door:\n\n' + p.text + (FROM ? '\n\n- ' + FROM : ''), t: 13, keep: true };
    } else if (p.type === 'letter') {
      removePickup(i); SFX.paper(); store.set('letter', true); openLetter(true);
    } else if (p.type === 'note') {
      S.notes++; S.notesGot.push(p.text); removePickup(i); SFX.paper(); P.coins += 25;
      S.noteShow = { text: p.text, t: 10 };
      banner('NOTE FOUND', S.notes + ' of ' + S.L.noteTotal + ' in this chapter', 1.8, '#e9e0c8');
    } else if (WEAPONS[p.type] && WEAPONS[p.type].side) {
      if (P.side === p.type) { if (P.pistolMag < magOf(WEAPONS[p.type])) { P.pistolMag = magOf(WEAPONS[p.type]); SFX.pickup(); } else S.prompt = S.prompt || WEAPONS[p.type].name; }
      else {
        S.prompt = 'E  ·  Take the ' + WEAPONS[p.type].name.toLowerCase() + ' (sidearm)';
        if (pressed.e) {
          const old = P.side; P.side = p.type; P.pistolMag = magOf(WEAPONS[p.type]);
          P.weapon = 'pistol'; P.reloadT = 0; P.swapT = 0.35; SFX.reload(); banner(WEAPONS[p.type].name.toUpperCase(), 'Sidearm · key 1', 1.4);
          p.type = old; refreshPickup(p); pressed.e = false;
        }
      }
    } else if (WEAPONS[p.type]) {
      if (P.primary && P.primary.type === p.type) {
        if (P.primary.reserve < WEAPONS[p.type].max || P.primary.mag < magOf(WEAPONS[p.type])) { P.primary.reserve = WEAPONS[p.type].max; P.primary.mag = magOf(WEAPONS[p.type]); SFX.pickup(); banner('AMMO RESTOCKED', '', 1.2); }
        else S.prompt = S.prompt || WEAPONS[p.type].name + ' (ammo full)';
      } else {
        S.prompt = 'E  ·  Take the ' + WEAPONS[p.type].name.toLowerCase();
        if (pressed.e) {
          const old = P.primary;
          P.primary = { type: p.type, mag: magOf(WEAPONS[p.type]), reserve: Math.round(WEAPONS[p.type].max * 0.6) };
          P.weapon = 'primary'; P.reloadT = 0; P.swapT = 0.35; SFX.reload(); banner(WEAPONS[p.type].name.toUpperCase(), 'Main gun · key 2', 1.4);
          if (old) { p.type = old.type; refreshPickup(p); } else removePickup(i);
          pressed.e = false;
        }
      }
    }
  }
  const L = S.L, ev = S.ev;
  if (L.secret && !L.secret.open && hyp(L.secret.pad.x - P.x, L.secret.pad.y - P.y) < 70) {
    S.prompt = 'E  ·  A keypad. Enter the code';
    if (pressed.e) { pressed.e = false; openKeypad(); }
  }
  if (L.lever && ev.state === 'pre' && hyp(L.lever.x - P.x, L.lever.y - P.y) < 75) {
    S.prompt = 'E  ·  Start the generator';
    if (pressed.e) {
      ev.state = 'hold'; ev.t = 45 * D.hold; ev.spawnT = 0;
      SFX.alarm(8); banner('GENERATOR RUNNING', 'Hold out until the gate opens', 3, '#ffd76f'); radio(STORY[2].gateLines);
      noise(P.x, P.y, 3000); startHorde(Math.round(14 * D.spawn), true);
      if (diffKey !== 'easy') setTimeout(() => { if (S && S.ev.state === 'hold') spawnAt('juggernaut', true, 10, 30); }, 12000);
      L.lights.forEach(l => { if (!l.safe) { l.r *= 1.35; l.f = 0; } });
    }
  }
  if (L.beacon && ev.state === 'reach' && hyp(L.beacon.x - P.x, L.beacon.y - P.y) < 85) {
    S.prompt = 'E  ·  Light the beacon';
    if (pressed.e) {
      ev.state = 'defend'; ev.t = 150 * D.hold; ev.spawnT = 2; S.cp = { room: 1, x: P.x, y: P.y, ang: P.ang, snap: snapPlayer(P) }; setTimeout(() => S && banner('CHECKPOINT', '', 1.6, '#7dffb0'), 2500);
      SFX.alarm(4); SFX.horde(); banner('THE BEACON IS LIT', 'Survive until the ferry arrives', 3.5, '#ffd696'); radio(STORY[3].beaconLines);
      noise(P.x, P.y, 5000);
    }
  }
  if (L.endRoom && inRoomPx(L.endRoom, P.x, P.y)) {
    S.prompt = 'E  ·  Seal the safe house door';
    if (pressed.e) chapterComplete();
  }
}
// ---------------------------------------------------------------- zombies
function steerTarget(z) {
  const P = S.P, L = S.L;
  const d = hyp(P.x - z.x, P.y - z.y);
  if (d < 320 && z.see) return { x: P.x, y: P.y };
  const cx = z.x / T | 0, cy = z.y / T | 0, f = S.flow, GW = L.GW;
  let best = f[cy * GW + cx], bx = cx, by = cy;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = cx + dx, ny = cy + dy;
    if (gridAt(L, nx, ny) !== 0) continue;
    if (dx && dy && (gridAt(L, cx + dx, cy) !== 0 || gridAt(L, cx, cy + dy) !== 0)) continue;
    const v = f[ny * GW + nx]; if (v < best) { best = v; bx = nx; by = ny; }
  }
  if (bx === cx && by === cy) return best === 65535 ? null : { x: P.x, y: P.y };
  return { x: (bx + 0.5) * T, y: (by + 0.5) * T };
}
function desire(z, tx, ty, sp) { const a = Math.atan2(ty - z.y, tx - z.x); return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, a }; }

function updateZombies(dt) {
  const P = S.P;
  for (const z of S.Z) {
    if (z.dead) continue;
    z.anim += dt; z.flash -= dt; z.atk -= dt; z.cd -= dt; z.t -= dt; z.shake = Math.max(0, z.shake - dt);
    const dx = P.x - z.x, dy = P.y - z.y, d = hyp(dx, dy);
    if (z.t <= 0) { z.t = 0.25 + Math.random() * 0.15; z.see = d < 900 && los(z.x, z.y, P.x, P.y); if (z.state === 'idle' && (d < (z.pose ? 150 : 230) || (d < (z.pose ? 280 : 520) * (P.lightOff ? 0.6 : 1) && z.see))) z.state = 'chase'; }
    if (z.pose && z.state !== 'idle') { z.pose = null; z.stun = Math.max(z.stun, 0.7); SFX.growlNear(); }
    let want = { vx: 0, vy: 0 };
    if (z.stun > 0) z.stun -= dt;
    else if (z.state === 'idle') {
      z.wander -= dt;
      if (z.wander <= 0 && !z.pose) { z.wander = rr(2, 5); if (Math.random() < 0.5) { const a = rr(0, TAU); z.wx = Math.cos(a) * 30; z.wy = Math.sin(a) * 30; z.ang = a; } else { z.wx = z.wy = 0; } }
      want = z.pose ? { vx: 0, vy: 0 } : { vx: z.wx, vy: z.wy };
      if (z.pose === 'feed' && d < 520 && Math.random() < dt * 1.2) SFX.chew(0.35 * (1 - d / 520));
      else if (Math.random() < dt * 0.06 && d < 700) SFX.groan(0.12 * (1 - d / 700) * (z.pose === 'sleep' ? 0.4 : 1));
    } else {
      want = ((z.boss && BOSS_AI[z.boss.id]) || ZBEHAVE[z.type] || ZBEHAVE.common)(z, d, dx, dy, dt) || want;
    }
    const acc = z.sub === 'leap' || z.sub === 'charge' ? 1 : Math.min(1, dt * 8);
    z.vx += (want.vx - z.vx) * acc; z.vy += (want.vy - z.vy) * acc;
    if (hyp(z.vx, z.vy) > 10 && z.sub !== 'pin') z.ang = Math.atan2(z.vy, z.vx);
    const hit = moveCircle(z, (z.vx + z.kbx) * dt, (z.vy + z.kby) * dt);
    const kd = Math.pow(0.002, dt); z.kbx *= kd; z.kby *= kd;
    if (hit && z.sub === 'charge') { z.sub = 'move'; z.stun = 1.4; z.cd = 3; S.shake = Math.max(S.shake, 8); SFX.thud(); }
    if (hit && z.sub === 'leap') { z.sub = 'move'; z.cd = 2; }
  }
  // separation
  const Z = S.Z;
  for (let i = 0; i < Z.length; i++) {
    const a = Z[i]; if (a.dead || a.sub === 'pin') continue;
    for (let j = i + 1; j < Z.length; j++) {
      const b = Z[j]; if (b.dead || b.sub === 'pin') continue;
      const dx = b.x - a.x; if (dx > 60 || dx < -60) continue;
      const dy = b.y - a.y, d = hyp(dx, dy), m = a.r + b.r - 2;
      if (d < m && d > 0.01) {
        const push = (m - d) / 2, nx = dx / d, ny = dy / d;
        const wa = a.type === 'nest' ? 0 : a.type === 'juggernaut' ? 0.1 : 1, wb = b.type === 'nest' ? 0 : b.type === 'juggernaut' ? 0.1 : 1;
        moveCircle(a, -nx * push * wa, -ny * push * wa); moveCircle(b, nx * push * wb, ny * push * wb);
      }
    }
    if (!S.P.pinnedBy || S.P.pinnedBy !== a) {
      const dx = a.x - P.x, dy = a.y - P.y, d = hyp(dx, dy), m = a.r + P.r;
      if (d < m && d > 0.01) moveCircle(a, dx / d * (m - d), dy / d * (m - d));
    }
  }
  S.growlT -= dt;
  for (const z of Z) {
    if (z.dead || z.state !== 'chase') continue;
    const d = hyp(z.x - P.x, z.y - P.y);
    if (z.ambush && d < 110) { z.ambush = false; SFX.stinger(); S.shake = Math.max(S.shake, 5); S.flick = Math.max(S.flick, 0.5); }
    else if (d < 120 && S.growlT <= 0 && Math.abs(angDiff(P.ang, Math.atan2(z.y - P.y, z.x - P.x))) > 1.9) { S.growlT = 3; SFX.growlNear(); }
  }
  S.Z = Z.filter(z => !z.dead);
}

const ZBEHAVE = {
  nest(z, d) {
    if (z.cd <= 0 && d < 1000) { z.cd = rr(4, 6) / D.spawn; if (S.Z.length < 60) { spawnNear(z, Math.random() < 0.25 ? 'runner' : 'common', 2); SFX.burst(); } }
    if (Math.random() < 0.01 && d < 700) SFX.groan(0.25);
    return { vx: 0, vy: 0 };
  },
  common(z, d, dx, dy) {
    if (Math.random() < 0.004 && d < 800) SFX.groan(0.1 * (1 - d / 800));
    if (d < z.r + S.P.r + 8) {
      if (z.atk <= 0) { z.atk = z.type === 'runner' ? 0.6 : 0.9; hitPlayer(ZT[z.type].dmg, z.x, z.y); }
      return { vx: 0, vy: 0 };
    }
    const t = steerTarget(z); if (!t) return { vx: 0, vy: 0 };
    return desire(z, t.x, t.y, z.speed);
  },
  leaper(z, d, dx, dy, dt) {
    const P = S.P;
    if (z.sub === 'pin') {
      z.x = P.x + Math.cos(z.ang) * 26; z.y = P.y + Math.sin(z.ang) * 26;
      hitPlayer(11 * dt, null, null);
      z.shake = 0.1;
      if (Math.random() < dt * 4) blood(P.x, P.y, 2);
      return { vx: 0, vy: 0 };
    }
    if (z.sub === 'crouch') {
      z.subT -= dt;
      if (z.subT <= 0) { z.sub = 'leap'; z.subT = 0.5; const a = Math.atan2(dy, dx); z.vx = Math.cos(a) * 720; z.vy = Math.sin(a) * 720; SFX.pounce(); }
      return { vx: 0, vy: 0 };
    }
    if (z.sub === 'leap') {
      z.subT -= dt;
      if (d < z.r + P.r + 6 && !P.pinnedBy) {
        z.sub = 'pin'; P.pinnedBy = z; P.mash = 0; P.healT = 0; P.reloadT = 0; z.ang = Math.atan2(z.y - P.y, z.x - P.x);
        hitPlayer(8, null, null); S.shake = 8; banner('PINNED!', 'Mash SPACE to kick it off', 1.6, '#ff8a6a');
        return { vx: 0, vy: 0 };
      }
      if (z.subT <= 0) { z.sub = 'move'; z.cd = 2.5; }
      return { vx: z.vx, vy: z.vy };
    }
    if (z.see && d < 330 && d > 70 && z.cd <= 0 && !P.pinnedBy) { z.sub = 'crouch'; z.subT = 0.6; SFX.hiss(); return { vx: 0, vy: 0 }; }
    if (Math.random() < 0.003) SFX.hiss();
    if (d < z.r + P.r + 8) { if (z.atk <= 0) { z.atk = 0.8; hitPlayer(5, z.x, z.y); } return { vx: 0, vy: 0 }; }
    const t = steerTarget(z); if (!t) return null;
    const v = desire(z, t.x, t.y, z.speed);
    if (z.see && d < 420) { const side = Math.sin(z.anim * 2.5) * 0.9; return { vx: v.vx * 0.6 - Math.sin(v.a) * z.speed * side, vy: v.vy * 0.6 + Math.cos(v.a) * z.speed * side }; }
    return v;
  },
  sporeback(z, d) {
    const P = S.P;
    if (d < 95 && z.cd <= 0) { z.cd = 5; S.clouds.push({ x: z.x, y: z.y, r: 75, t: 4, dur: 4 }); SFX.burst(); }
    if (Math.random() < 0.005) SFX.groan(0.18);
    if (d < z.r + P.r + 8) { if (z.atk <= 0) { z.atk = 1.1; hitPlayer(ZT.sporeback.dmg, z.x, z.y); } return { vx: 0, vy: 0 }; }
    const t = steerTarget(z); if (!t) return null;
    return desire(z, t.x, t.y, z.speed);
  },
  howler(z, d, dx, dy, dt) {
    if (z.sub === 'scream') {
      z.subT -= dt; z.shake = 0.1;
      if (z.subT <= 0) { z.sub = 'move'; z.cd = 22; if (D.respawn) startHorde(Math.round(11 * D.spawn)); noise(z.x, z.y, 2000); }
      return { vx: 0, vy: 0 };
    }
    if (z.see && d < 650 && z.cd <= 0) { z.sub = 'scream'; z.subT = 1.8; SFX.scream(); banner('A HOWLER IS SCREAMING', 'Kill it before it finishes', 1.8, '#ff8a6a'); return { vx: 0, vy: 0 }; }
    if (z.see && d < 280) { const a = Math.atan2(-dy, -dx) + Math.sin(z.anim) * 0.6; return { vx: Math.cos(a) * z.speed, vy: Math.sin(a) * z.speed }; }
    if (z.see && d < 460) { const a = Math.atan2(dy, dx) + Math.PI / 2; const s = Math.sin(z.anim * 0.7) > 0 ? 1 : -1; return { vx: Math.cos(a) * z.speed * 0.6 * s, vy: Math.sin(a) * z.speed * 0.6 * s }; }
    if (d < z.r + S.P.r + 8) { if (z.atk <= 0) { z.atk = 1; hitPlayer(ZT.howler.dmg, z.x, z.y); } }
    const t = steerTarget(z); if (!t) return null;
    return desire(z, t.x, t.y, z.speed);
  },
  juggernaut(z, d, dx, dy, dt) {
    const P = S.P;
    if (z.sub === 'windup') {
      z.subT -= dt; z.shake = 0.1;
      if (z.subT <= 0) { z.sub = 'charge'; z.subT = 0.95; const a = Math.atan2(dy, dx); z.vx = Math.cos(a) * 540; z.vy = Math.sin(a) * 540; }
      return { vx: 0, vy: 0 };
    }
    if (z.sub === 'charge') {
      z.subT -= dt;
      if (d < z.r + P.r + 4) { hitPlayer(28, z.x, z.y, 150); z.sub = 'move'; z.cd = 4; return { vx: 0, vy: 0 }; }
      if (z.subT <= 0) { z.sub = 'move'; z.cd = 3.5; }
      return { vx: z.vx, vy: z.vy };
    }
    if (Math.random() < 0.004) SFX.roar();
    if (z.see && d < 440 && d > 130 && z.cd <= 0) { z.sub = 'windup'; z.subT = 0.75; SFX.roar(); return { vx: 0, vy: 0 }; }
    if (d < z.r + P.r + 10) { if (z.atk <= 0) { z.atk = 1.2; hitPlayer(ZT.juggernaut.dmg, z.x, z.y, 90); } return { vx: 0, vy: 0 }; }
    const t = steerTarget(z); if (!t) return null;
    return desire(z, t.x, t.y, z.speed);
  },
};


// ---------------------------------------------------------------- effects
function updateEffects(dt) {
  const P = S.P;
  for (const p of S.parts) {
    p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.h += p.vh * dt; p.vh -= 9.8 * dt; p.vx *= 0.93; p.vy *= 0.93;
    if (p.h < 0.01) { p.h = 0.01; p.vh = 0; p.vx *= 0.5; p.vy *= 0.5; if (p.blood && !p.landed) { p.landed = true; if (Math.random() < 0.12) addDecal('drop', p.x, p.y, rr(2, 5)); } }
  }
  S.parts = S.parts.filter(p => p.t > 0);
  S.tracers.forEach(t => t.t -= dt); S.tracers = S.tracers.filter(t => t.t > 0);
  S.flashes.forEach(t => t.t -= dt); S.flashes = S.flashes.filter(t => t.t > 0);
  for (const th of S.throws) {
    th.t += dt;
    if (th.t >= th.dur && !th.done) {
      th.done = true;
      if (th.kind === 'nade') { explode(th.x1, th.y1); continue; }
      SFX.glass(); SFX.fire();
      S.fires.push({ x: th.x1, y: th.y1, r: 100, t: 8, dur: 8 });
      addDecal('scorch', th.x1, th.y1, 100);
      noise(th.x1, th.y1, 500);
    }
  }
  S.throws = S.throws.filter(t => !t.done);
  for (const gb of S.globs) { gb.t += dt; if (gb.t >= gb.dur && !gb.done) { gb.done = true; S.clouds.push({ x: gb.x1, y: gb.y1, r: 85, t: 4, dur: 4 }); SFX.burst(); } }
  S.globs = S.globs.filter(gb => !gb.done);
  if (S.subs.length) { const cur = S.subs[0]; if (!cur.started) { cur.started = true; if (cur.who === VARGA) SFX.radio(); } cur.t -= dt; if (cur.t <= 0) S.subs.shift(); }
  if (S.noteShow) { S.noteShow.t -= dt; if (S.noteShow.t <= 0) S.noteShow = null; }
  if (S.tips && S.tips.length) { if (S.tipDelay > 0) S.tipDelay -= dt; else { S.tips[0].t -= dt; if (S.tips[0].t <= 0) { S.tips.shift(); S.tipDelay = 1.2; } } }
  for (const f of S.fires) {
    f.t -= dt;
    for (const z of S.Z) if (hyp(z.x - f.x, z.y - f.y) < f.r + z.r * 0.5) { damageZombie(z, (z.type === 'juggernaut' || z.type === 'nest' ? 120 : 55) * dt); z.burn = 0.5; }
    if (hyp(P.x - f.x, P.y - f.y) < f.r) hitPlayer(9 * dt);
    if (Math.random() < dt * 40) S.parts.push({ x: f.x + rr(-f.r, f.r) * 0.8, y: f.y + rr(-f.r, f.r) * 0.8, h: rr(0, 0.5), vx: rr(-20, 20), vy: rr(-20, 20), vh: rr(1.5, 3.5), t: rr(0.3, 0.8), col: pick([0xffb03a, 0xff7a2a, 0xffd46a]), ember: true });
  }
  S.fires = S.fires.filter(f => f.t > 0);
  for (const z of S.Z) if (z.burn > 0) z.burn -= dt;
  let inCloud = false;
  for (const c of S.clouds) { c.t -= dt; if (hyp(P.x - c.x, P.y - c.y) < c.r * Math.min(1, c.t / 1 + 0.3)) inCloud = true; }
  if (inCloud) { hitPlayer(13 * dt); SFX.cough(); P.hurt = Math.max(P.hurt, 0.3); }
  S.clouds = S.clouds.filter(c => c.t > 0);
  S.banners.forEach(b => b.t -= dt); S.banners = S.banners.filter(b => b.t > 0);
  S.shake = Math.max(0, S.shake - dt * 20);
  const tense = S.dir.queue > 0 || S.ev.state === 'hold' || S.ev.state === 'defend' || S.ev.state === 'escape' || S.boss;
  S.beatT -= dt;
  if (tense && S.beatT <= 0) { S.beatT = S.boss && S.boss.boss ? 0.3 : 0.46; S.beatN = (S.beatN || 0) + 1; SFX.beat(S.beatN % 4 === 0); if (S.beatN % 8 === 4) SFX.tone(220, 0.18, 'triangle', 0.06); }
  S.heartT -= dt;
  if (P.hp < 30 && S.heartT <= 0) { S.heartT = 0.95; SFX.heart(); }
}

// ---------------------------------------------------------------- flow control
function update(dt) {
  S.time += dt;
  S.flowT -= dt; if (S.flowT <= 0) { S.flowT = 0.2; computeFlow(); }
  updatePlayer(dt);
  if (mode !== 'play') return;
  updateZombies(dt);
  updateDirector(dt);
  updateEvents(dt);
  updateEffects(dt);
}
function releasePointer() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) {} }
// ---- checkpoints, revive and save
function snapPlayer(P) {
  return { hp: P.hp, primary: P.primary ? { ...P.primary } : null, pistolMag: P.pistolMag, side: P.side, medkits: P.medkits, firebombs: P.firebombs, adrenaline: P.adrenaline,
    coins: P.coins, fuse: P.fuse, magMul: P.magMul, dmgMul: P.dmgMul, maxHp: P.maxHp, perks: P.perks.slice(), weapon: P.weapon };
}
function cpSpot(k) { const L = S.L, r = L.rooms[k]; return k === 0 ? { x: L.start.x, y: L.start.y } : { x: (r.x - 0.5) * T, y: (r.cy + 0.5) * T }; }
function setCheckpoint(k) {
  const sp = cpSpot(k);
  S.cp = { room: k, x: sp.x, y: sp.y, ang: 0, snap: snapPlayer(S.P) };
  banner('CHECKPOINT', 'Progress saved', 1.6, '#7dffb0');
  saveProgress();
}
function saveProgress() {
  if (!S || !S.cp) return;
  let mid = null;
  if (!S.C.finale && S.cp.room > 0) {
    const sn = S.cp.snap, tot = runTotals(); tot.notes -= S.notes;
    mid = { runSeed: S.C.runSeed, room: S.cp.room, fuse: !!sn.fuse, notes: S.notesGot.slice(), killed: D.reset ? [] : [...S.killed], lo: { ...sn, primary: sn.primary ? { ...sn.primary } : null, perks: sn.perks.slice(), totals: tot } };
  }
  store.set('save', { ch: S.ch, loadout: lastLoadout, mid });
}
function vanish(z) { z.dead = true; if (z.m) { disposeZombieMesh(z.m); z.m = null; } }
function applyResume(mid) {
  const L = S.L, P = S.P, k = mid.room, r = L.rooms[k], sp = cpSpot(k);
  P.x = sp.x; P.y = sp.y; P.ang = 0; P.fuse = !!mid.fuse;
  S.cp = { room: k, x: sp.x, y: sp.y, ang: 0, snap: snapPlayer(P) };
  let fuseGone = P.fuse;
  (L.events || []).forEach(e => {
    if (e.k >= k) return;
    if (e.kind === 'nest' && e.nest) vanish(e.nest);
    if (e.kind === 'fuse') fuseGone = true;
    (e.tiles || []).forEach(i => { if (L.grid[i] === 4) L.grid[i] = 0; });
    e.state = e.kind === 'blackout' ? 'done' : 'open'; e.seen = true;
  });
  if (L.gate && k > L.gate.room) { S.ev.state = 'open'; L.gate.tiles.forEach(i => L.grid[i] = 0); }
  const found = store.get('keeps', []);
  L.pickups = L.pickups.filter(q => !(q.type === 'note' && mid.notes.includes(q.text)) && q.type !== 'pinned' && !(q.type === 'keep' && found.includes(q.ki)) && !(q.type === 'fuse' && fuseGone));
  S.notes = mid.notes.length; S.notesGot = mid.notes.slice();
  (mid.killed || []).forEach(i => S.killed.add(i));
  S.Z.forEach(z => { if (z.x < (r.x - 1) * T || (z.pid != null && S.killed.has(z.pid))) vanish(z); }); S.Z = S.Z.filter(z => !z.dead);
  setTimeout(() => S && banner('CHECKPOINT', 'Picking up where you left off', 2.2, '#7dffb0'), 4200);
}
function revive() {
  if (mode !== 'dead' || !S || !S.cp) return;
  const P = S.P, c = S.cp, sn = c.snap, L = S.L;
  Object.assign(P, sn, { primary: sn.primary ? { ...sn.primary } : null, perks: sn.perks.slice() });
  P.hp = Math.max(sn.hp, P.maxHp * 0.7);
  Object.assign(P, { x: c.x, y: c.y, ang: c.ang, pitch: 0, pinnedBy: null, mash: 0, reloadT: 0, healT: 0, hurt: 0, adrenT: 0, fireCd: 0.4, swapT: 0.3, dmgDirs: [], kick: 0 });
  // clear the fight: everything that was chasing her goes, bosses reset
  if (S.boss && S.boss.boss && !S.boss.dead) { if (S.C.finale) S.boss.hp = S.boss.maxHp; else { vanish(S.boss); S.boss = null; S.bossState = 'none'; } }
  S.Z.forEach(z => { if (!z.dead && z.state === 'chase' && !z.boss && z.type !== 'nest') { vanish(z); if (z.pid != null) S.killed.add(z.pid); } });
  S.Z = S.Z.filter(z => !z.dead); if (S.boss && S.boss.dead) S.boss = null;
  if (D.reset && S.roster) { // Survivor and Nightmare: the dead ahead of the checkpoint get back up, right where they first were
    const edge = (L.rooms[c.room] ? L.rooms[c.room].x - 1 : 0) * T, alive = new Set(S.Z.map(z => z.pid));
    S.roster.forEach((q, i) => {
      if (alive.has(i) || q.x < edge || hyp(q.x - c.x, q.y - c.y) < 260) return;
      const z = spawnZombie(q.type, q.x, q.y, false, true); z.pid = i; if (q.pose) z.pose = q.pose; S.killed.delete(i);
    });
  }
  (L.events || []).forEach(e => {
    if (e.state !== 'active') return;
    if (e.kind === 'trap') { (e.closed || []).forEach(i => { if (L.grid[i] === 4) L.grid[i] = 0; }); e.closed = []; e.state = 'idle'; e.dirty = true; }
    else if (e.kind === 'hold') e.state = 'idle';
    else if (e.kind === 'fuse') openLock(e, 'THE SHUTTER IS UP', '');
  });
  if (S.ev.state === 'hold' && L.lever) S.ev.state = 'pre';
  S.fires = []; S.clouds = []; S.globs = []; S.throws = []; S.splats = []; S.subs = []; S.noteShow = null; S.flashes = [];
  S.dir.horde = rr(S.C.horde[0], S.C.horde[1]); S.dir.queue = 0; S.dir.special = rr(S.C.special[0], S.C.special[1]);
  computeFlow(); buildMinimap();
  mode = 'play'; show(null); last = performance.now(); lockPointer();
  banner('BACK ON YOUR FEET', 'Last checkpoint', 2.4, '#7dffb0');
}
function die() {
  if (mode !== 'play') return; mode = 'dead'; mouse.down = false; releasePointer();
  $('#dead-line').textContent = pick([`${HERO} fought to the last round.`, 'The horde was too thick tonight.', 'So close. The Morning Star is still waiting.', 'Dawn is coming. Try again.']);
  setTimeout(() => show('s-dead'), 900);
}
function runTotals() { const t = S.totals, s = S.stats; return { notes: (t.notes || 0) + S.notes, kills: t.kills + s.kills, specials: t.specials + s.specials, shots: t.shots + s.shots, hits: t.hits + s.hits, dmg: t.dmg + s.dmg, time: t.time + S.time }; }
function statsHTML(all) {
  const s = all ? runTotals() : { ...S.stats, time: S.time }, acc = s.shots ? Math.round(s.hits / s.shots * 100) : 0;
  const notes = all ? `${runTotals().notes}/${TOTAL_NOTES}` : `${S.notes}/${S.L.noteTotal}`;
  return [[s.kills, 'Zombies'], [s.specials, 'Specials'], [notes, "Theo's notes"], [fmt(s.time), 'Time'], [acc + '%', 'Accuracy']]
    .map(([v, k]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
}
function chapterComplete() {
  if (mode !== 'play') return;
  mode = 'complete'; mouse.down = false; SFX.door(); releasePointer();
  const P = S.P;
  const next = S.ch + 1;
  const lo = { hp: Math.max(P.hp, 50), primary: P.primary ? { ...P.primary } : null, pistolMag: P.pistolMag, side: P.side, medkits: P.medkits, firebombs: P.firebombs,
    adrenaline: P.adrenaline, coins: P.coins + 40, magMul: P.magMul, dmgMul: P.dmgMul, maxHp: P.maxHp, perks: P.perks.slice(), totals: runTotals() };
  S.nextLoadout = lo;
  store.set('progress', Math.max(store.get('progress', 0), next));
  store.set('save', { ch: next, loadout: lo });
  $('#cp-title').textContent = S.C.name;
  $('#cp-stats').innerHTML = statsHTML();
  renderShop();
  $('#cp-line').textContent = STORY[S.ch].done || '';
  show('s-complete');
}
// ---------------------------------------------------------------- armory (between chapters)
const SHOP = [
  { id: 'smg', name: 'Machine pistol', desc: 'Fast, light, 50 rounds', price: 120, kind: 'gun' },
  { id: 'shotgun', name: 'Pump shotgun', desc: 'Close-range stopper', price: 80, kind: 'gun' },
  { id: 'carbine', name: 'Carbine', desc: 'Reliable all-rounder', price: 150, kind: 'gun' },
  { id: 'autoshotgun', name: 'Combat shotgun', desc: 'Semi-auto, 10 shells', price: 220, kind: 'gun' },
  { id: 'rifle', name: 'Hunting rifle', desc: 'Punches through four', price: 240, kind: 'gun' },
  { id: 'launcher', name: 'Flare launcher', desc: 'Explosive flares', price: 320, kind: 'gun' },
  { id: 'revolver', name: 'Revolver', desc: 'Sidearm, hits hard', price: 150, kind: 'side' },
  { id: 'ammo', name: 'Ammo refill', desc: 'Fill your main gun', price: 30, kind: 'ammo' },
  { id: 'medkits', name: 'Med kit', desc: 'Carry up to 2', price: 60, kind: 'item', max: 2 },
  { id: 'adrenaline', name: 'Adrenaline shot', desc: 'Carry up to 2', price: 40, kind: 'item', max: 2 },
  { id: 'firebombs', name: 'Firebomb', desc: 'Carry up to 2', price: 40, kind: 'item', max: 2 },
  { id: 'mags', name: 'Extended mags', desc: '+30% magazine size', price: 160, kind: 'perk' },
  { id: 'hollow', name: 'Hollow points', desc: '+20% bullet damage', price: 200, kind: 'perk' },
  { id: 'kevlar', name: 'Kevlar vest', desc: 'Max health 125', price: 220, kind: 'perk' },
];
function shopState(it, lo) {
  if (it.kind === 'gun') return lo.primary && lo.primary.type === it.id ? 'owned' : '';
  if (it.kind === 'side') return lo.side === it.id ? 'owned' : '';
  if (it.kind === 'ammo') return !lo.primary || lo.primary.reserve >= WEAPONS[lo.primary.type].max ? 'full' : '';
  if (it.kind === 'item') return (lo[it.id] || 0) >= it.max ? 'full' : '';
  return (lo.perks || []).includes(it.id) ? 'owned' : '';
}
function renderShop() {
  const lo = S.nextLoadout, box = $('#shop-items'); if (!lo || !box) return;
  lo.coins = lo.coins || 0;
  $('#coins').textContent = lo.coins;
  box.innerHTML = '';
  for (const it of SHOP) {
    const st = shopState(it, lo), b = document.createElement('button');
    const have = it.kind === 'item' ? ` · have ${lo[it.id] || 0}` : '';
    b.innerHTML = `<span>${it.name}</span><small>${it.desc}${have}</small><span class="price">${st === 'owned' ? 'Owned' : st === 'full' ? 'Full' : it.price + ' coins'}</span>`;
    if (st === 'owned') b.className = 'owned';
    b.disabled = !!st || lo.coins < it.price;
    b.onclick = () => buy(it);
    box.appendChild(b);
  }
}
function buy(it) {
  const lo = S.nextLoadout; if (!lo || shopState(it, lo) || lo.coins < it.price) return;
  lo.coins -= it.price;
  const mm = lo.magMul || 1, mag = w => Math.round(w.mag * (w.proj ? 1 : mm));
  if (it.kind === 'gun') lo.primary = { type: it.id, mag: mag(WEAPONS[it.id]), reserve: Math.round(WEAPONS[it.id].max * 0.6) };
  else if (it.kind === 'side') { lo.side = it.id; lo.pistolMag = mag(WEAPONS[it.id]); }
  else if (it.kind === 'ammo') lo.primary.reserve = WEAPONS[lo.primary.type].max;
  else if (it.kind === 'item') lo[it.id] = (lo[it.id] || 0) + 1;
  else {
    lo.perks = (lo.perks || []).concat(it.id);
    if (it.id === 'mags') { lo.magMul = 1.3; if (lo.primary) lo.primary.mag = mag(WEAPONS[lo.primary.type]); lo.pistolMag = mag(WEAPONS[lo.side || 'pistol']); }
    if (it.id === 'hollow') lo.dmgMul = 1.2;
    if (it.id === 'kevlar') { lo.maxHp = 125; lo.hp = Math.min(125, (lo.hp || 50) + 25); }
  }
  SFX.coin(); SFX.reload();
  store.set('save', { ch: S.ch + 1, loadout: lo });
  renderShop();
}
function victory() {
  if (mode !== 'play') return;
  mode = 'ending'; mouse.down = false; releasePointer();
  store.set('progress', 4); store.set('save', null); store.set('won', true);
  const allNotes = runTotals().notes >= TOTAL_NOTES;
  $('#e-story').textContent = `The Morning Star's horn rolled across the water as ${HERO} reached the end of the pier. Hands reached down and pulled ${HERO} aboard, and the ropes came off.\n\nTheo was at the rail. Thinner, filthy, and grinning, with a ratty stuffed shark sticking out of his bag. "Told you she'd come," he said to the Captain, and then he didn't say anything for a long time.\n\nBehind them the city burned down to embers and the lighthouse kept turning. Then the sun came up over the harbor, gold and warm, and for the first time in three nights it was quiet.` + (allNotes ? `\n\nYou found every one of Theo's notes. He wants them back. You're keeping them.` : '');
  $('#e-stats').innerHTML = statsHTML(true);
  fillDedication('e');
  $('#e-after').textContent = String(G.afterCredits || '').trim();
  $('#e-ps').textContent = LETTER && !store.get('letter', false) ? 'P.S. There is a locked door near the warehouses in Harbor Light. Only you know the code.' : '';
  const got = store.get('keeps', []).length;
  $('#e-keeps').textContent = KEEPS.length ? `Keepsakes found: ${got} of ${KEEPS.length}` + (got < KEEPS.length ? '. The rest are still hiding in the side rooms.' : '. Every single one.') : '';
  setTimeout(() => show('s-ending'), 1500);
}

// ---------------------------------------------------------------- 3D: textures & shared assets
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = n >> 8 & 255, b = n & 255;
  if (k < 0) { r *= 1 + k; g *= 1 + k; b *= 1 + k; } else { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
const MAX_ANISO = renderer.capabilities.getMaxAnisotropy();
function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = MAX_ANISO;
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function brickTex(base) {
  return canvasTex(128, 384, (g, w, h) => {
    g.fillStyle = shade(base, -0.5); g.fillRect(0, 0, w, h);
    const bh = 24, bw = 64;
    for (let r = 0; r < h / bh; r++) { const off = (r % 2) * bw / 2; for (let c = -1; c < w / bw + 1; c++) { g.fillStyle = shade(base, (Math.random() - 0.55) * 0.3); g.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4); } }
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, Math.random() * 7 + 1, 0, TAU); g.fill(); }
    const gr = g.createLinearGradient(0, h * 0.55, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.6)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
const softTex = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
softTex.shared = true;
const crateTex = canvasTex(256, 256, (g) => {
  g.fillStyle = '#7a5a35'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 32) { g.fillStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.1})`; g.fillRect(0, i, 256, 30); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, i + 30, 256, 2); }
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(40,25,10,${Math.random() * 0.3})`; g.fillRect(Math.random() * 256, Math.random() * 256, Math.random() * 30 + 4, 1); }
  g.strokeStyle = '#4a3420'; g.lineWidth = 22; g.strokeRect(11, 11, 234, 234); g.beginPath(); g.moveTo(14, 14); g.lineTo(242, 242); g.moveTo(242, 14); g.lineTo(14, 242); g.stroke();
  g.fillStyle = '#2a2622'; [[18, 18], [238, 18], [18, 238], [238, 238]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 5, 0, TAU); g.fill(); });
  g.fillStyle = 'rgba(20,14,8,.55)'; g.font = '700 30px "IBM Plex Mono", monospace'; g.textAlign = 'center'; g.fillText('FRAGILE', 128, 140);
});
crateTex.shared = true;
const BOX = new THREE.BoxGeometry(1, 1, 1); BOX.shared = true;
const SPH = new THREE.SphereGeometry(1, 10, 8); SPH.shared = true;
const CYL = new THREE.CylinderGeometry(1, 1, 1, 14); CYL.shared = true;
const CIRC = new THREE.CircleGeometry(1, 16); CIRC.shared = true;
const sharedMat = m => { m.shared = true; return m; };
const EYE_MAT = { common: sharedMat(new THREE.MeshBasicMaterial({ color: 0xffb070 })), special: sharedMat(new THREE.MeshBasicMaterial({ color: 0xff3020 })) };
const DECAL_MAT = {
  pool: sharedMat(GFX_HIGH ? new THREE.MeshStandardMaterial({ color: 0x3a0504, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) : new THREE.MeshBasicMaterial({ color: 0x3a0705, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
  drop: sharedMat(new THREE.MeshBasicMaterial({ color: 0x4a0a08, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
  scorch: sharedMat(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, map: softTex, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })),
};
function part(mat, w, h, d, x, y, z, parent, shadow) {
  const m = new THREE.Mesh(BOX, mat); m.scale.set(w, h, d); m.position.set(x, y, z);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  parent.add(m); return m;
}
const lam = GFX_HIGH
  ? (c, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.82, metalness: 0 }, extra || {}))
  : (c, extra) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, extra || {}));
const std = (c, rough, metal, extra) => GFX_HIGH ? new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: rough, metalness: metal }, extra || {})) : new THREE.MeshLambertMaterial(Object.assign({ color: c }, extra || {}));
const CAP = new THREE.CapsuleGeometry(0.5, 1, 4, 10); CAP.shared = true;
const BALL = new THREE.SphereGeometry(1, 16, 12); BALL.shared = true;
function cap(mat, w, len, d, x, y, z, parent, shadow = true) {
  const m = new THREE.Mesh(CAP, mat); m.scale.set(w, len / 2, d); m.position.set(x, y, z);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  parent.add(m); return m;
}
function ball(mat, sx, sy, sz, x, y, z, parent, shadow) {
  const m = new THREE.Mesh(BALL, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  parent.add(m); return m;
}

// ---------------------------------------------------------------- 3D: detailed procedural textures (color + height -> normal map)
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function normalFromHeight(hc, strength) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const c = makeCanvas(w, h), x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data;
  const H = (i, j) => src[(((j + h) % h) * w + ((i + w) % w)) * 4] / 255;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = (H(i + 1, j) - H(i - 1, j)) * strength, dy = (H(i, j + 1) - H(i, j - 1)) * strength;
    const l = Math.sqrt(dx * dx + dy * dy + 1), o = (j * w + i) * 4;
    d[o] = (-dx / l * 0.5 + 0.5) * 255; d[o + 1] = (dy / l * 0.5 + 0.5) * 255; d[o + 2] = (1 / l * 0.5 + 0.5) * 255; d[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = MAX_ANISO; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.shared = true; return t;
}
function texFrom(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = MAX_ANISO; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.shared = true; return t; }
function blotch(g, x, y, r, col, n = 7) { g.fillStyle = col; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(x + rr(-r, r) * 0.7, y + rr(-r, r) * 0.7, r * rr(0.25, 0.6), 0, TAU); g.fill(); } }
function handprint(g, x, y, s, a) {
  g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.fillStyle = 'rgba(95,8,6,.85)';
  g.beginPath(); g.ellipse(0, 0, 9, 11, 0, 0, TAU); g.fill();
  [[-9, -14, -0.5], [-4, -19, -0.15], [2, -20, 0.05], [8, -17, 0.3], [12, -4, 1.1]].forEach(([fx, fy, fa]) => { g.save(); g.translate(fx, fy); g.rotate(fa); g.fillRect(-2.2, -7, 4.4, 12); g.restore(); });
  for (let i = 0; i < 3; i++) g.fillRect(rr(-8, 8), 8, 2, rr(10, 40));
  g.restore();
}
// brick wall: 256 x 768 for a 1 m x 3.2 m face; variant 0 plain, 1 bloody, 2 scrawled
const WALL_WORDS = ['THEY HEAR YOU', 'DONT LOOK BACK', 'NO ONE IS COMING', 'HUSH', 'IT WATCHES', 'TURN BACK', 'RUN', 'NOT SAFE'];
function wallSet(base, variant, seed) {
  const R = mulberry(seed), w = 256, h = 768;
  const col = makeCanvas(w, h), hc = makeCanvas(w, h), g = col.getContext('2d'), hg = hc.getContext('2d');
  g.fillStyle = shade(base, -0.62); g.fillRect(0, 0, w, h); hg.fillStyle = '#222'; hg.fillRect(0, 0, w, h);
  const bh = 48, bw = 128;
  for (let r = 0; r < h / bh; r++) {
    const off = (r % 2) * bw / 2;
    for (let c = -1; c < w / bw + 1; c++) {
      const x0 = c * bw + off + 4, y0 = r * bh + 4, bwi = bw - 8, bhe = bh - 8;
      { const k = -0.28 + (R() - 0.5) * 0.3, n0 = parseInt(base.slice(1), 16), tint = R() < 0.3 ? [10, 2, -4] : R() < 0.4 ? [-3, 0, 3] : [0, 0, 0]; const f = 1 + k; g.fillStyle = `rgb(${clamp(((n0 >> 16) * f + tint[0]) | 0, 0, 255)},${clamp(((n0 >> 8 & 255) * f + tint[1]) | 0, 0, 255)},${clamp(((n0 & 255) * f + tint[2]) | 0, 0, 255)})`; g.fillRect(x0, y0, bwi, bhe); }
      for (let k = 0; k < 40; k++) { g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${R() * 0.22})` : `rgba(255,240,220,${R() * 0.06})`; g.fillRect(x0 + R() * bwi, y0 + R() * bhe, R() * 6 + 1, R() * 4 + 1); }
      const hv = 150 + R() * 60 | 0; hg.fillStyle = `rgb(${hv},${hv},${hv})`; hg.fillRect(x0, y0, bwi, bhe);
      hg.fillStyle = 'rgba(255,255,255,.25)'; hg.fillRect(x0 + 2, y0 + 2, bwi - 4, bhe - 4);
      for (let k = 0; k < 2; k++) { if (R() < 0.4) continue; const ex = R() < 0.5 ? x0 : x0 + bwi, cy = y0 + R() * bhe, cr = R() * 10 + 4; hg.fillStyle = 'rgba(40,40,40,.9)'; g.fillStyle = 'rgba(0,0,0,.3)'; for (const c2 of [hg, g]) { c2.beginPath(); c2.moveTo(ex, cy - cr); c2.lineTo(ex + (ex === x0 ? cr : -cr) * rr(0.6, 1.4), cy + rr(-3, 3)); c2.lineTo(ex, cy + cr); c2.fill(); } }
      for (let k = 0; k < 18; k++) { const v = 120 + R() * 90 | 0; hg.fillStyle = `rgba(${v},${v},${v},.6)`; hg.fillRect(x0 + R() * bwi, y0 + R() * bhe, R() * 4 + 1, R() * 3 + 1); }
    }
  }
  // grime: water streaks from the top, damp rising from the floor
  for (let i = 0; i < 26; i++) { const x = R() * w, len = R() * h * 0.6; const gr = g.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, 'rgba(10,8,6,.45)'); gr.addColorStop(1, 'rgba(10,8,6,0)'); g.fillStyle = gr; g.fillRect(x, 0, R() * 10 + 2, len); }
  const damp = g.createLinearGradient(0, h * 0.62, 0, h); damp.addColorStop(0, 'rgba(8,10,6,0)'); damp.addColorStop(1, 'rgba(8,10,6,.82)'); g.fillStyle = damp; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) blotch(g, R() * w, h * (0.75 + R() * 0.25), 10 + R() * 18, 'rgba(30,40,18,.22)', 4);
  if (variant === 1) {
    for (let i = 0; i < 2; i++) handprint(g, 50 + R() * 150, 330 + R() * 160, 1.4 + R() * 0.6, rr(-0.5, 0.5));
    g.fillStyle = 'rgba(85,6,4,.8)'; for (let i = 0; i < 4; i++) { const x = 40 + R() * 170, y = 300 + R() * 140; g.fillRect(x, y, 12 + R() * 8, 80 + R() * 220); }
    blotch(g, 128, 420 + R() * 60, 46, 'rgba(90,6,4,.55)', 10);
  } else if (variant >= 2) {
    const word = WALL_WORDS[R() * WALL_WORDS.length | 0], words = word.split(' ');
    g.save(); g.fillStyle = R() < 0.5 ? 'rgba(110,8,6,.9)' : 'rgba(225,220,205,.75)'; g.font = '700 44px "Special Elite", "Courier New", monospace'; g.textAlign = 'center';
    words.forEach((wd, i) => { g.save(); g.translate(128, 330 + i * 52); g.rotate(rr(-0.08, 0.08)); g.fillText(wd, 0, 0); g.restore(); });
    g.fillRect(40, 330 + words.length * 52, 170 * R() + 20, 3);
    g.restore();
  }
  const out = { map: texFrom(col), normalMap: normalFromHeight(hc, 6) }; out.map.shared = out.normalMap.shared = false; return out;
}
// tiling ground detail: cracks + pores in the normal map, puddles in the roughness map (wet floors reflect your flashlight)
const GROUND = (() => {
  const w = 512, R = mulberry(77);
  const hc = makeCanvas(w, w), hg = hc.getContext('2d'), rc = makeCanvas(w, w), rg = rc.getContext('2d');
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, w, w);
  for (let i = 0; i < 9000; i++) { const v = 100 + R() * 70 | 0; hg.fillStyle = `rgba(${v},${v},${v},.5)`; hg.fillRect(R() * w, R() * w, R() * 3 + 1, R() * 3 + 1); }
  for (let i = 0; i < 400; i++) { hg.fillStyle = `rgba(40,40,40,${R() * 0.6})`; hg.beginPath(); hg.arc(R() * w, R() * w, R() * 3 + 0.5, 0, TAU); hg.fill(); }
  hg.strokeStyle = 'rgba(20,20,20,.9)'; hg.lineWidth = 2;
  for (let i = 0; i < 14; i++) { let x = R() * w, y = R() * w; hg.beginPath(); hg.moveTo(x, y); for (let k = 0; k < 9; k++) { x += rr(-30, 30); y += rr(-30, 30); hg.lineTo(x, y); } hg.stroke(); }
  hg.fillStyle = 'rgba(20,20,20,.8)'; hg.fillRect(0, 0, w, 3); hg.fillRect(0, 0, 3, w); hg.fillRect(0, w / 2, w, 2); hg.fillRect(w / 2, 0, 2, w);
  rg.fillStyle = '#e0e0e0'; rg.fillRect(0, 0, w, w);
  for (let i = 0; i < 2600; i++) { const v = 180 + R() * 75 | 0; rg.fillStyle = `rgb(${v},${v},${v})`; rg.fillRect(R() * w, R() * w, 4, 4); }
  for (let i = 0; i < 7; i++) { const x = R() * w, y = R() * w, r = 30 + R() * 60; const gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(25,25,25,1)'); gr.addColorStop(0.7, 'rgba(40,40,40,.9)'); gr.addColorStop(1, 'rgba(224,224,224,0)'); rg.fillStyle = gr; for (const ox of [-w, 0, w]) for (const oy of [-w, 0, w]) { rg.save(); rg.translate(ox, oy); rg.beginPath(); rg.ellipse(x, y, r * 1.4, r, R() * 3, 0, TAU); rg.fill(); rg.restore(); } }
  return { normalMap: normalFromHeight(hc, 3), roughnessMap: texFrom(rc, false) };
})();
// material whose normal/roughness maps tile `rep` times across a single big texture
function detailMat(opts, rep) {
  const m = new THREE.MeshStandardMaterial(opts);
  m.onBeforeCompile = sh => {
    sh.uniforms.detailRep = { value: rep };
    sh.fragmentShader = 'uniform vec2 detailRep;\n' + sh.fragmentShader
      .replace('texture2D( normalMap, vUv )', 'texture2D( normalMap, vUv * detailRep )')
      .replace('texture2D( roughnessMap, vUv )', 'texture2D( roughnessMap, vUv * detailRep )');
  };
  return m;
}
// zombie skin and clothing: near-white detail maps tinted by each material's color
const FLESH = (() => {
  const w = 256, R = mulberry(5);
  const c = makeCanvas(w, w), g = c.getContext('2d'), hc = makeCanvas(w, w), hg = hc.getContext('2d');
  g.fillStyle = '#b4b2aa'; g.fillRect(0, 0, w, w); hg.fillStyle = '#888'; hg.fillRect(0, 0, w, w);
  for (let i = 0; i < 60; i++) blotch(g, R() * w, R() * w, 8 + R() * 26, `rgba(${90 + R() * 60 | 0},${70 + R() * 40 | 0},${60 + R() * 30 | 0},.14)`, 5);
  for (let i = 0; i < 18; i++) blotch(g, R() * w, R() * w, 6 + R() * 14, 'rgba(70,30,60,.18)', 4);
  g.lineWidth = 1.2;
  for (let i = 0; i < 34; i++) { let x = R() * w, y = R() * w; g.strokeStyle = `rgba(${60 + R() * 40 | 0},20,${50 + R() * 40 | 0},.4)`; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += rr(-14, 14); y += rr(-14, 14); g.lineTo(x, y); } g.stroke(); }
  for (let i = 0; i < 16; i++) { const x = R() * w, y = R() * w, r = 3 + R() * 9; g.fillStyle = 'rgba(70,6,4,.85)'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.fillStyle = 'rgba(150,40,30,.6)'; g.beginPath(); g.arc(x, y, r * 0.55, 0, TAU); g.fill(); hg.fillStyle = '#222'; hg.beginPath(); hg.arc(x, y, r, 0, TAU); hg.fill(); hg.fillStyle = '#aaa'; hg.beginPath(); hg.arc(x, y, r * 0.5, 0, TAU); hg.fill(); }
  for (let i = 0; i < 2500; i++) { const v = 110 + R() * 60 | 0; hg.fillStyle = `rgb(${v},${v},${v})`; hg.fillRect(R() * w, R() * w, 2, 2); }
  return { map: texFrom(c), normalMap: normalFromHeight(hc, 4) };
})();
const CLOTHTEX = (() => {
  const w = 256, R = mulberry(9);
  const c = makeCanvas(w, w), g = c.getContext('2d'), hc = makeCanvas(w, w), hg = hc.getContext('2d');
  g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, w, w); hg.fillStyle = '#808080'; hg.fillRect(0, 0, w, w);
  for (let y = 0; y < w; y += 2) { hg.fillStyle = 'rgba(0,0,0,.18)'; hg.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 3) { hg.fillStyle = 'rgba(255,255,255,.1)'; hg.fillRect(x, 0, 1, w); }
  for (let i = 0; i < 40; i++) blotch(g, R() * w, R() * w, 8 + R() * 30, 'rgba(40,32,24,.16)', 5);
  for (let i = 0; i < 12; i++) { blotch(g, R() * w, R() * w, 8 + R() * 22, 'rgba(80,6,4,.6)', 6); }
  for (let i = 0; i < 10; i++) { const x = R() * w, y = R() * w; g.fillStyle = 'rgba(70,4,3,.6)'; g.fillRect(x, y, 3 + R() * 4, 20 + R() * 60); }
  for (let i = 0; i < 9; i++) { const x = R() * w, y = R() * w, r = 6 + R() * 12; g.fillStyle = 'rgba(25,14,12,.9)'; g.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, rr2 = r * rr(0.5, 1.2); g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } g.fill(); hg.fillStyle = '#2a2a2a'; hg.beginPath(); hg.arc(x, y, r, 0, TAU); hg.fill(); }
  return { map: texFrom(c), normalMap: normalFromHeight(hc, 2.5) };
})();
const BLOOD_MAT = sharedMat(std(0x2a0302, 0.2, 0.05));
const BONE_MAT = sharedMat(std(0x9a8f78, 0.75, 0));
const TOOTH_MAT = sharedMat(std(0xb8ad8a, 0.4, 0));
const SOCKET_MAT = sharedMat(new THREE.MeshBasicMaterial({ color: 0x050202 }));
const fleshMat = c => GFX_HIGH ? new THREE.MeshStandardMaterial({ color: c, map: FLESH.map, normalMap: FLESH.normalMap, roughness: 0.62, metalness: 0 }) : new THREE.MeshLambertMaterial({ color: c, map: FLESH.map });
const clothMat = c => GFX_HIGH ? new THREE.MeshStandardMaterial({ color: c, map: CLOTHTEX.map, normalMap: CLOTHTEX.normalMap, roughness: 0.92, metalness: 0 }) : new THREE.MeshLambertMaterial({ color: c, map: CLOTHTEX.map });

// flashlight + muzzle light ride on the camera
const flashlight = new THREE.SpotLight(0xfff1d6, 1.45, 26, 0.44, 0.6, 1.6);
flashlight.position.set(0.22, -0.18, 0.1);
flashlight.castShadow = true;
flashlight.shadow.mapSize.set(1024, 1024);
flashlight.shadow.camera.near = 0.2; flashlight.shadow.camera.far = 30;
flashlight.shadow.bias = -0.0006;
camera.add(flashlight);
flashlight.target.position.set(0, -0.2, -10); camera.add(flashlight.target);
const fill = new THREE.PointLight(0xfff1d6, 0.35, 4, 1.5); camera.add(fill);

// view model (rendered in its own pass so it never clips into walls)
const vmScene = new THREE.Scene();
vmScene.add(new THREE.AmbientLight(0xffffff, 0.32));
const vmSun = new THREE.DirectionalLight(0xffe8c8, 0.4); vmSun.position.set(0.9, 0.7, -0.3); vmScene.add(vmSun);
const vmFlashLight = new THREE.PointLight(0xffc870, 0, 2, 1); vmFlashLight.position.set(0.2, -0.1, -0.8); vmScene.add(vmFlashLight);
if (GFX_HIGH) { // soft studio reflections so the guns look like metal
  const es = new THREE.Scene(), box = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x15171a, side: THREE.BackSide })); es.add(box);
  const panel = (c, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
  panel(0x5e5c58, 0, 4.9, 0, 6, 2); panel(0x262c33, -4.9, 2.6, 0, 3, 0.6); panel(0x4a443c, 4.9, 0.5, -2, 1.5, 3);
  const pm = new THREE.PMREMGenerator(renderer); vmScene.environment = pm.fromScene(es, 0.04).texture; pm.dispose();
}
const _vE = new THREE.Vector3();
const VM = (() => {
  // materials: polymer, blued steel, bright steel, walnut, brass, rubber, gloves and the survivor's jacket
  const woodTex = (() => { const c = makeCanvas(64, 256), g = c.getContext('2d'); g.fillStyle = '#6a4424'; g.fillRect(0, 0, 64, 256); for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(${Math.random() < 0.5 ? '40,22,10' : '120,80,45'},${Math.random() * 0.45})`; g.lineWidth = Math.random() * 2 + 0.5; g.beginPath(); let x = Math.random() * 64; g.moveTo(x, 0); for (let y = 0; y <= 256; y += 16) { x += (Math.random() - 0.5) * 3; g.lineTo(x, y); } g.stroke(); } for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(20,12,6,.25)'; g.fillRect(Math.random() * 64, Math.random() * 256, 3, 1); } return texFrom(c); })();
  const poly = std(0x1d1f22, 0.62, 0.05), gun = std(0x1a1d21, 0.5, 0.7), steel = std(0x8a9096, 0.25, 0.9), wood = std(0xffffff, 0.5, 0, { map: woodTex });
  const brass = std(0xc9a040, 0.28, 1.0), rubber = std(0x101010, 0.9, 0), orange = std(0xd0602a, 0.45, 0.1), red = std(0xa82a20, 0.5, 0), white = std(0xe9e3d6, 0.6, 0);
  const glove = std(0x0f0d0b, 0.75, 0), knuckle = std(0x070707, 0.6, 0.1), sleeve = std(0x141c1e, 0.95, 0), glass = std(0x0c1a2e, 0.05, 0.6), tritium = new THREE.MeshBasicMaterial({ color: 0x7dff9a }), lensM = new THREE.MeshBasicMaterial({ color: 0xfff4d8 }), dotM = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
  [poly, gun, steel, wood, brass, rubber, orange, red, white, glove, knuckle, sleeve, glass].forEach(m => { m.envMapIntensity = m === steel || m === brass || m === glass ? 0.7 : m === gun ? 0.3 : 0.12; });
  const C8 = new THREE.CylinderGeometry(1, 1, 1, 8), C16 = new THREE.CylinderGeometry(1, 1, 1, 16), TOR = new THREE.TorusGeometry(1, 0.16, 6, 14, Math.PI);
  const root = new THREE.Group(); root.scale.setScalar(0.82); root.position.set(-0.02, 0.01, 0); vmScene.add(root);
  const mk = () => { const g = new THREE.Group(); root.add(g); g.visible = false; return g; };
  const grp = (par, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); return g; };
  const bx = (m, w, h, d, x, y, z, par) => part(m, w, h, d, x, y, z, par);
  const cz = (m, r, len, x, y, z, par, geo = C16) => { const c = new THREE.Mesh(geo, m); c.scale.set(r, len, r); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); par.add(c); return c; };
  const cy = (m, r, len, x, y, z, par, geo = C16) => { const c = new THREE.Mesh(geo, m); c.scale.set(r, len, r); c.position.set(x, y, z); par.add(c); return c; };
  const guard = (par, x, y, z, s = 0.022) => { const t = new THREE.Mesh(TOR, gun); t.scale.setScalar(s); t.rotation.set(0, Math.PI / 2, Math.PI); t.position.set(x, y, z); par.add(t); };
  const rail = (par, x, y, z, len) => { bx(gun, 0.02, 0.008, len, x, y, z, par); for (let i = 0; i < len / 0.012; i++) bx(gun, 0.022, 0.006, 0.005, x, y + 0.006, z - len / 2 + 0.006 + i * 0.012, par); };
  const limb = (m, par, x, y, z, dx, dy, dz, len, w) => { const d = new THREE.Vector3(dx, dy, dz).normalize(), c = cap(m, w, len, w * 1.05, x + d.x * len / 2, y + d.y * len / 2, z + d.z * len / 2, par, false); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); return c; };
  // right hand wrapped round a grip at (x,y,z); the forearm runs back towards the camera
  const rHand = (par, x, y, z, tilt = 0.25) => {
    const h = grp(par, x, y, z); h.rotation.x = tilt;
    cap(glove, 0.05, 0.1, 0.075, 0.024, 0, 0.008, h, false);
    for (let i = 0; i < 4; i++) { ball(glove, 0.011, 0.012, 0.015, -0.004, 0.032 - i * 0.022, -0.034, h); ball(knuckle, 0.009, 0.01, 0.012, -0.022, 0.03 - i * 0.022, -0.02, h); }
    const th = cap(glove, 0.02, 0.07, 0.022, -0.02, 0.05, 0.0, h, false); th.rotation.x = 1.25;
    limb(knuckle, h, 0.02, -0.05, 0.03, 0.25, -0.5, 1, 0.05, 0.068); limb(sleeve, h, 0.03, -0.065, 0.06, 0.25, -0.5, 1, 0.42, 0.085);
    return h;
  };
  // left (support) hand cupped under a handguard at (x,y,z)
  const lHand = (par, x, y, z) => {
    const h = grp(par, x, y, z);
    const palm = cap(glove, 0.06, 0.1, 0.085, 0, -0.03, 0, h, false); palm.rotation.z = Math.PI / 2 - 0.3;
    for (let i = 0; i < 4; i++) ball(glove, 0.012, 0.014, 0.012, 0.03, -0.005 + (i % 2) * 0.004, -0.03 + i * 0.02, h);
    const th = cap(glove, 0.02, 0.06, 0.02, -0.03, 0.005, -0.02, h, false); th.rotation.x = 1.4;
    limb(knuckle, h, -0.02, -0.05, 0.03, -0.55, -0.55, 1, 0.05, 0.068); limb(sleeve, h, -0.04, -0.07, 0.06, -0.55, -0.55, 1, 0.45, 0.085);
    return h;
  };
  const ud = (g, o) => { g.userData = Object.assign({ muzzle: new THREE.Vector3(), base: new THREE.Vector3(), eject: null, shell: 'brass' }, o); };

  // ---- service pistol: moving slide, night sights, magazine
  const pistol = mk();
  const pSlide = grp(pistol, 0, 0.028, -0.07);
  bx(gun, 0.034, 0.032, 0.2, 0, 0, 0, pSlide);
  for (let i = 0; i < 6; i++) bx(poly, 0.036, 0.024, 0.003, 0, 0, 0.065 + i * 0.006, pSlide);
  bx(steel, 0.006, 0.014, 0.04, 0.016, 0.008, -0.01, pSlide);
  bx(gun, 0.006, 0.009, 0.01, 0, 0.02, -0.092, pSlide); ball(tritium, 0.002, 0.002, 0.001, 0, 0.022, -0.087, pSlide);
  bx(gun, 0.026, 0.009, 0.01, 0, 0.02, 0.09, pSlide); ball(tritium, 0.002, 0.002, 0.001, -0.007, 0.022, 0.096, pSlide); ball(tritium, 0.002, 0.002, 0.001, 0.007, 0.022, 0.096, pSlide);
  cz(steel, 0.008, 0.012, 0, 0.03, -0.172, pistol);
  bx(poly, 0.031, 0.024, 0.17, 0, 0.002, -0.07, pistol); rail(pistol, 0, -0.012, -0.13, 0.05);
  const pg = bx(poly, 0.03, 0.11, 0.048, 0, -0.06, 0.035, pistol); pg.rotation.x = 0.22;
  bx(poly, 0.03, 0.012, 0.03, 0, 0.0, 0.07, pistol);
  guard(pistol, 0, -0.012, -0.02); bx(gun, 0.006, 0.022, 0.006, 0, -0.018, -0.012, pistol);
  const pMag = grp(pistol, 0, -0.06, 0.035); pMag.rotation.x = 0.22; bx(poly, 0.033, 0.012, 0.054, 0, -0.06, 0, pMag); bx(gun, 0.026, 0.11, 0.04, 0, -0.01, 0, pMag);
  rHand(pistol, 0, -0.055, 0.04); lHand(pistol, -0.03, -0.05, 0.02);
  ud(pistol, { muzzle: new THREE.Vector3(0, 0.03, -0.18), base: new THREE.Vector3(0.2, -0.2, -0.42), eject: new THREE.Vector3(0.02, 0.035, -0.06), slide: pSlide, slideZ: -0.07, kickBack: 0.035, mag: pMag, magY: -0.06 });

  // ---- revolver: turning cylinder, hammer, walnut grip
  const revolver = mk();
  bx(steel, 0.03, 0.05, 0.09, 0, 0.012, -0.01, revolver);
  cz(steel, 0.011, 0.17, 0, 0.033, -0.135, revolver); bx(steel, 0.012, 0.012, 0.17, 0, 0.047, -0.135, revolver); bx(steel, 0.02, 0.02, 0.13, 0, 0.018, -0.125, revolver);
  bx(steel, 0.004, 0.014, 0.02, 0, 0.058, -0.21, revolver); bx(gun, 0.014, 0.006, 0.01, 0, 0.044, 0.035, revolver);
  const rCyl = grp(revolver, 0, 0.024, -0.012); cz(gun, 0.029, 0.05, 0, 0, 0, rCyl);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; cz(rubber, 0.007, 0.052, Math.cos(a) * 0.017, Math.sin(a) * 0.017, 0, rCyl, C8); bx(gun, 0.006, 0.006, 0.04, Math.cos(a + 0.52) * 0.028, Math.sin(a + 0.52) * 0.028, 0, rCyl); }
  const rHam = grp(revolver, 0, 0.04, 0.04); bx(gun, 0.008, 0.028, 0.012, 0, 0.012, 0, rHam);
  const rg = bx(wood, 0.034, 0.105, 0.046, 0, -0.06, 0.05, revolver); rg.rotation.x = 0.38;
  guard(revolver, 0, -0.016, -0.004); bx(gun, 0.006, 0.022, 0.006, 0, -0.02, 0.002, revolver);
  rHand(revolver, 0, -0.055, 0.055, 0.38); lHand(revolver, -0.03, -0.05, 0.04);
  ud(revolver, { muzzle: new THREE.Vector3(0, 0.033, -0.225), base: new THREE.Vector3(0.2, -0.2, -0.42), shell: null, cyl: rCyl, hammer: rHam });

  // ---- pump shotgun: sliding wooden pump, side saddle of shells
  const shotgun = mk();
  bx(gun, 0.045, 0.06, 0.17, 0, 0, -0.02, shotgun); bx(steel, 0.003, 0.02, 0.06, 0.023, 0.005, -0.03, shotgun);
  cz(gun, 0.012, 0.52, 0, 0.022, -0.36, shotgun); cz(gun, 0.011, 0.42, 0, -0.008, -0.32, shotgun); ball(brass, 0.004, 0.004, 0.004, 0, 0.037, -0.615, shotgun);
  bx(gun, 0.03, 0.02, 0.03, 0, 0.007, -0.56, shotgun);
  const sPump = grp(shotgun, 0, -0.01, -0.3); cz(wood, 0.023, 0.17, 0, 0, 0, sPump); for (let i = 0; i < 6; i++) cz(rubber, 0.0245, 0.006, 0, 0, -0.06 + i * 0.024, sPump);
  lHand(sPump, 0, -0.03, 0);
  const sw = bx(wood, 0.036, 0.06, 0.08, 0, -0.035, 0.08, shotgun); sw.rotation.x = -0.35;
  const ss = bx(wood, 0.04, 0.08, 0.24, 0, -0.06, 0.22, shotgun); ss.rotation.x = -0.1; bx(rubber, 0.042, 0.085, 0.02, 0, -0.075, 0.34, shotgun);
  bx(poly, 0.012, 0.04, 0.1, -0.029, 0.004, -0.02, shotgun);
  for (let i = 0; i < 4; i++) { cy(red, 0.009, 0.04, -0.036, 0.004, -0.055 + i * 0.023, shotgun); cy(brass, 0.0095, 0.012, -0.036, -0.02, -0.055 + i * 0.023, shotgun); }
  guard(shotgun, 0, -0.03, 0.02); rHand(shotgun, 0, -0.06, 0.08, 0.4);
  ud(shotgun, { muzzle: new THREE.Vector3(0, 0.022, -0.63), base: new THREE.Vector3(0.19, -0.2, -0.36), eject: new THREE.Vector3(0.026, 0.01, -0.03), shell: 'red', pump: sPump, pumpZ: -0.3 });

  // ---- combat shotgun: polymer, box magazine, rail, ghost-ring sights
  const autoshotgun = mk();
  bx(poly, 0.05, 0.08, 0.22, 0, 0, -0.03, autoshotgun); rail(autoshotgun, 0, 0.044, -0.04, 0.18);
  const ar1 = new THREE.Mesh(TOR, gun); ar1.scale.setScalar(0.012); ar1.position.set(0, 0.062, 0.05); autoshotgun.add(ar1);
  cz(gun, 0.013, 0.34, 0, 0.018, -0.31, autoshotgun); bx(poly, 0.032, 0.022, 0.26, 0, 0.038, -0.29, autoshotgun);
  for (let i = 0; i < 6; i++) ball(rubber, 0.006, 0.006, 0.01, 0.016, 0.038, -0.38 + i * 0.035, autoshotgun);
  bx(poly, 0.046, 0.045, 0.15, 0, -0.012, -0.21, autoshotgun); bx(gun, 0.004, 0.018, 0.006, 0, 0.058, -0.42, autoshotgun);
  const aMag = grp(autoshotgun, 0, -0.06, -0.07); aMag.rotation.x = 0.15; bx(poly, 0.04, 0.12, 0.075, 0, -0.03, 0, aMag); bx(red, 0.041, 0.01, 0.06, 0, 0.02, 0, aMag);
  const ag = bx(poly, 0.032, 0.1, 0.045, 0, -0.07, 0.06, autoshotgun); ag.rotation.x = 0.28;
  cz(gun, 0.008, 0.22, 0, 0.0, 0.19, autoshotgun); cz(gun, 0.006, 0.2, 0, -0.05, 0.2, autoshotgun); bx(rubber, 0.032, 0.09, 0.02, 0, -0.03, 0.31, autoshotgun);
  const aCh = grp(autoshotgun, 0.03, 0.018, -0.06); bx(steel, 0.012, 0.012, 0.025, 0, 0, 0, aCh);
  guard(autoshotgun, 0, -0.04, 0.02); rHand(autoshotgun, 0, -0.065, 0.065, 0.28); lHand(autoshotgun, 0, -0.04, -0.21);
  ud(autoshotgun, { muzzle: new THREE.Vector3(0, 0.018, -0.49), base: new THREE.Vector3(0.19, -0.2, -0.36), eject: new THREE.Vector3(0.03, 0.015, -0.03), shell: 'red', slide: aCh, slideZ: -0.06, kickBack: 0.05, mag: aMag, magY: -0.06 });

  // ---- carbine: railed upper, curved magazine, red-dot sight, weapon light
  const carbine = mk();
  bx(gun, 0.042, 0.045, 0.2, 0, 0.01, -0.02, carbine); bx(gun, 0.038, 0.04, 0.13, 0, -0.03, 0.0, carbine);
  rail(carbine, 0, 0.037, -0.13, 0.4);
  cz(poly, 0.026, 0.22, 0, 0.008, -0.23, carbine, C8); cz(gun, 0.008, 0.14, 0, 0.01, -0.4, carbine); cz(gun, 0.012, 0.045, 0, 0.01, -0.49, carbine, C8);
  bx(gun, 0.005, 0.04, 0.008, 0, 0.06, -0.31, carbine);
  const optic = grp(carbine, 0, 0.065, -0.04); cz(gun, 0.018, 0.06, 0, 0, 0, optic); cz(glass, 0.015, 0.002, 0, 0, -0.03, optic); cz(glass, 0.015, 0.002, 0, 0, 0.03, optic); ball(dotM, 0.0018, 0.0018, 0.001, 0, 0.0, -0.028, optic); bx(gun, 0.02, 0.025, 0.03, 0, -0.022, 0, optic); cy(gun, 0.008, 0.014, 0, 0.022, 0, optic);
  const cMag = grp(carbine, 0, -0.05, -0.065); bx(gun, 0.03, 0.08, 0.058, 0, -0.035, 0, cMag); const cm2 = bx(gun, 0.03, 0.07, 0.055, 0, -0.1, 0.012, cMag); cm2.rotation.x = 0.28;
  const cgr = bx(poly, 0.03, 0.09, 0.042, 0, -0.075, 0.055, carbine); cgr.rotation.x = 0.3;
  cz(gun, 0.014, 0.17, 0, 0.005, 0.17, carbine); bx(poly, 0.04, 0.075, 0.13, 0, -0.012, 0.27, carbine); bx(rubber, 0.041, 0.08, 0.015, 0, -0.012, 0.34, carbine);
  cz(poly, 0.013, 0.06, 0.03, -0.005, -0.3, carbine); cz(lensM, 0.011, 0.002, 0.03, -0.005, -0.331, carbine);
  const cBolt = grp(carbine, 0.022, 0.012, -0.02); bx(steel, 0.004, 0.016, 0.04, 0, 0, 0, cBolt);
  guard(carbine, 0, -0.045, 0.012); rHand(carbine, 0, -0.07, 0.06, 0.3); lHand(carbine, 0, -0.032, -0.24);
  ud(carbine, { muzzle: new THREE.Vector3(0, 0.01, -0.52), base: new THREE.Vector3(0.19, -0.19, -0.38), eject: new THREE.Vector3(0.025, 0.015, -0.02), slide: cBolt, slideZ: -0.02, kickBack: 0.03, mag: cMag, magY: -0.05 });

  // ---- machine pistol: compact, vertical foregrip, wire stock
  const smg = mk();
  bx(poly, 0.045, 0.07, 0.24, 0, 0, -0.06, smg); bx(gun, 0.04, 0.015, 0.2, 0, 0.042, -0.06, smg);
  cz(gun, 0.016, 0.07, 0, 0.008, -0.215, smg, C8); for (let i = 0; i < 3; i++) ball(rubber, 0.005, 0.005, 0.008, 0.015, 0.008, -0.2 - i * 0.02, smg); cz(steel, 0.007, 0.02, 0, 0.008, -0.255, smg);
  bx(gun, 0.004, 0.016, 0.006, 0, 0.056, -0.15, smg); bx(gun, 0.02, 0.012, 0.008, 0, 0.056, 0.04, smg);
  const sfg = bx(poly, 0.03, 0.09, 0.035, 0, -0.075, -0.16, smg);
  const sgr = bx(poly, 0.032, 0.1, 0.045, 0, -0.07, 0.02, smg); sgr.rotation.x = 0.15;
  const sMag = grp(smg, 0, -0.07, 0.02); sMag.rotation.x = 0.15; bx(gun, 0.026, 0.09, 0.04, 0, -0.08, 0.002, sMag); bx(poly, 0.03, 0.012, 0.046, 0, -0.125, 0.002, sMag);
  cz(steel, 0.004, 0.2, 0.02, 0.01, 0.15, smg, C8); cz(steel, 0.004, 0.2, -0.02, 0.01, 0.15, smg, C8); bx(rubber, 0.05, 0.06, 0.012, 0, 0.0, 0.25, smg);
  const sKnob = grp(smg, -0.027, 0.028, -0.1); bx(steel, 0.01, 0.01, 0.03, 0, 0, 0, sKnob);
  guard(smg, 0, -0.04, -0.02); rHand(smg, 0, -0.065, 0.03, 0.15);
  { const h = grp(smg, 0, -0.07, -0.16); const p2 = cap(glove, 0.055, 0.1, 0.075, 0.0, 0, 0.012, h, false); for (let i = 0; i < 4; i++) ball(glove, 0.011, 0.012, 0.015, 0.004, 0.03 - i * 0.022, -0.026, h); limb(sleeve, h, -0.01, -0.06, 0.04, -0.45, -0.6, 1, 0.45, 0.085); }
  ud(smg, { muzzle: new THREE.Vector3(0, 0.008, -0.27), base: new THREE.Vector3(0.18, -0.18, -0.4), eject: new THREE.Vector3(0.025, 0.02, -0.05), slide: sKnob, slideZ: -0.1, kickBack: 0.03, mag: sMag, magY: -0.07 });

  // ---- hunting rifle: walnut stock, scope, working bolt
  const rifle = mk();
  bx(wood, 0.04, 0.045, 0.34, 0, -0.02, -0.26, rifle); const rw = bx(wood, 0.036, 0.055, 0.12, 0, -0.035, 0.06, rifle); rw.rotation.x = -0.3;
  const rb = bx(wood, 0.04, 0.09, 0.22, 0, -0.065, 0.21, rifle); rb.rotation.x = -0.08; bx(wood, 0.03, 0.03, 0.12, 0, -0.01, 0.21, rifle); bx(rubber, 0.042, 0.095, 0.02, 0, -0.07, 0.325, rifle);
  cz(gun, 0.018, 0.2, 0, 0.015, -0.05, rifle); cz(gun, 0.011, 0.5, 0, 0.018, -0.43, rifle); cz(gun, 0.013, 0.03, 0, 0.018, -0.67, rifle);
  cz(gun, 0.014, 0.26, 0, 0.075, -0.06, rifle); cz(gun, 0.022, 0.07, 0, 0.078, -0.21, rifle); cz(gun, 0.019, 0.05, 0, 0.076, 0.07, rifle); cz(glass, 0.016, 0.003, 0, 0.076, 0.096, rifle); cz(glass, 0.019, 0.003, 0, 0.078, -0.246, rifle);
  cy(gun, 0.008, 0.02, 0, 0.095, -0.06, rifle); const tz = cy(gun, 0.008, 0.02, 0.02, 0.075, -0.06, rifle); tz.rotation.z = Math.PI / 2;
  for (const z2 of [-0.12, 0.01]) { bx(gun, 0.03, 0.05, 0.015, 0, 0.05, z2, rifle); }
  const rBolt = grp(rifle, 0.018, 0.02, 0.03); const bh = cap(steel, 0.008, 0.05, 0.008, 0.025, 0, 0, rBolt, false); bh.rotation.z = Math.PI / 2; ball(steel, 0.01, 0.01, 0.01, 0.05, 0, 0, rBolt); cz(steel, 0.012, 0.05, 0, 0, 0, rBolt);
  guard(rifle, 0, -0.048, 0.02); rHand(rifle, 0, -0.07, 0.08, 0.45); lHand(rifle, 0, -0.04, -0.27);
  ud(rifle, { muzzle: new THREE.Vector3(0, 0.018, -0.69), base: new THREE.Vector3(0.19, -0.19, -0.36), eject: new THREE.Vector3(0.025, 0.025, 0.0), shell: 'big', bolt: rBolt, boltZ: 0.03 });

  // ---- flare launcher: break-action, flare visible in the breech when it opens
  const launcher = mk();
  bx(poly, 0.045, 0.05, 0.1, 0, -0.005, 0.02, launcher);
  const lBar = grp(launcher, 0, -0.01, -0.03); cz(orange, 0.034, 0.34, 0, 0.03, -0.17, lBar); cz(poly, 0.037, 0.03, 0, 0.03, -0.33, lBar); cz(rubber, 0.026, 0.004, 0, 0.03, -0.346, lBar);
  bx(std(0xe0c020, 0.5, 0), 0.07, 0.008, 0.02, 0, 0.03, -0.1, lBar); cz(red, 0.028, 0.06, 0, 0.03, 0.01, lBar); cz(brass, 0.03, 0.01, 0, 0.03, 0.04, lBar);
  bx(gun, 0.004, 0.03, 0.006, 0, 0.075, -0.3, lBar); bx(gun, 0.03, 0.03, 0.006, 0, 0.06, 0.03, launcher);
  lHand(lBar, 0, -0.012, -0.18);
  const lgr = bx(poly, 0.032, 0.1, 0.045, 0, -0.07, 0.06, launcher); lgr.rotation.x = 0.25;
  cz(gun, 0.008, 0.2, 0, 0.0, 0.17, launcher); bx(rubber, 0.03, 0.08, 0.015, 0, -0.02, 0.27, launcher);
  guard(launcher, 0, -0.035, 0.02); rHand(launcher, 0, -0.065, 0.065, 0.25);
  ud(launcher, { muzzle: new THREE.Vector3(0, 0.02, -0.4), base: new THREE.Vector3(0.2, -0.2, -0.38), shell: null, brk: lBar });

  // ---- med kit
  const medkit = mk(); bx(white, 0.24, 0.17, 0.09, 0, 0, 0, medkit); bx(red, 0.05, 0.12, 0.1, 0, 0, 0, medkit); bx(red, 0.13, 0.04, 0.1, 0, 0, 0, medkit); bx(rubber, 0.08, 0.02, 0.02, 0, 0.095, 0, medkit);
  rHand(medkit, 0.12, -0.02, 0.02, 0); lHand(medkit, -0.11, -0.04, 0.0);
  ud(medkit, { base: new THREE.Vector3(0.05, -0.2, -0.38), shell: null });

  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffd27a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  flash.scale.set(0.35, 0.35, 1); flash.visible = false; root.add(flash);
  // ejected casings
  const shells = []; for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(C8, brass); m.visible = false; vmScene.add(m); shells.push({ m, t: 0, v: new THREE.Vector3(), s: new THREE.Vector3() }); }
  const shellMat = { brass, red, big: brass };
  const eject = (g) => {
    const u = g.userData; if (!u.eject || !u.shell) return;
    const sh = shells.find(o => o.t <= 0) || shells[0];
    _vE.copy(u.eject); g.localToWorld(_vE); sh.m.position.copy(_vE);
    const big = u.shell !== 'brass'; sh.m.material = shellMat[u.shell]; sh.m.scale.set(big ? 0.008 : 0.0045, big ? 0.028 : 0.016, big ? 0.008 : 0.0045);
    sh.v.set(rr(0.7, 1.1), rr(0.6, 1.0), rr(0.0, 0.3)); sh.s.set(rr(-20, 20), rr(-20, 20), rr(-20, 20)); sh.t = 0.7; sh.m.visible = true;
  };
  // ---- katana: curved blade, brass guard, wrapped grip, held in both hands
  const katana = mk();
  const kb = grp(katana, 0, 0, 0); kb.rotation.set(-0.5, 0.15, 0.1);
  const wrapM = std(0x0d0b0a, 0.85, 0), wrapT = std(0x3a2a1a, 0.8, 0), edge = std(0xd8dde2, 0.12, 1.0), bladeM = std(0x9aa3ab, 0.2, 1.0);
  edge.envMapIntensity = 1.0; bladeM.envMapIntensity = 0.85; wrapM.envMapIntensity = wrapT.envMapIntensity = 0.1;
  cy(wrapM, 0.017, 0.27, 0, 0, 0, kb);
  for (let i = 0; i < 8; i++) { const d = bx(wrapT, 0.036, 0.012, 0.012, 0, -0.115 + i * 0.033, 0, kb); d.rotation.y = Math.PI / 4; d.rotation.z = (i % 2 ? 0.5 : -0.5); }
  cy(brass, 0.019, 0.02, 0, -0.142, 0, kb);
  const tsuba = cy(gun, 0.05, 0.01, 0, 0.142, 0, kb); tsuba.scale.z = 0.042;
  bx(brass, 0.012, 0.03, 0.032, 0, 0.163, 0, kb);
  const SEG = 8, L0 = 0.178, SL = 0.1;
  for (let i = 0; i < SEG; i++) {
    const t0 = i / SEG, y = L0 + (i + 0.5) * SL, zc = -0.06 * (t0 + 0.5 / SEG) ** 2, w = i === SEG - 1 ? 0.018 : 0.03;
    const seg = bx(bladeM, 0.005, SL + 0.004, w, 0, y, zc + 0.002, kb); seg.rotation.x = -0.12 * t0;
    const e = bx(edge, 0.0022, SL + 0.004, 0.006, 0, y, zc - w / 2 + 0.002, kb); e.rotation.x = -0.12 * t0;
  }
  const tip = bx(edge, 0.004, 0.05, 0.016, 0, L0 + SEG * SL + 0.012, -0.06 - 0.004, kb); tip.rotation.x = 0.6;
  kb.updateMatrix(); const hp = (yy) => new THREE.Vector3(0, yy, 0).applyMatrix4(kb.matrix);
  { const a = hp(0.075), b = hp(-0.07); rHand(katana, a.x, a.y - 0.01, a.z, -0.55); rHand(katana, b.x - 0.01, b.y - 0.012, b.z, -0.55); }
  ud(katana, { base: new THREE.Vector3(0.27, -0.3, -0.45), shell: null });
  return { root, pistol, shotgun, carbine, smg, autoshotgun, rifle, launcher, revolver, medkit, katana, flash, shells, eject, lastShots: 0 };
})();

// ---------------------------------------------------------------- 3D: scene building
const R3 = { scene: null };
function disposeScene(sc) {
  sc.remove(camera);
  sc.traverse(o => {
    if (o.geometry && !o.geometry.shared) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.shared) return; if (m.map && !m.map.shared) m.map.dispose(); if (m.normalMap && !m.normalMap.shared) m.normalMap.dispose(); m.dispose(); });
  });
}
function floorTexture(L) {
  const th = L.C.theme, P = Math.max(8, Math.min(32, Math.floor(4096 / Math.max(L.GW, L.GH))));
  const R = mulberry(L.C.seed + 11);
  return canvasTex(L.GW * P, L.GH * P, (g) => {
    for (let y = 0; y < L.GH; y++) for (let x = 0; x < L.GW; x++) {
      const i = y * L.GW + x, gv = L.grid[i], px = x * P, py = y * P;
      const safe = (L.startRoom && inRect(L.startRoom, x, y)) || (L.endRoom && inRect(L.endRoom, x, y));
      if (gv === 5) { g.fillStyle = '#0a1622'; g.fillRect(px, py, P, P); g.fillStyle = 'rgba(120,170,210,.08)'; g.fillRect(px + R() * P * 0.5, py + R() * P, P * 0.5, 1.5); continue; }
      if (L.dock && inRect(L.dock, x, y)) { g.fillStyle = (x % 2) ? '#4a3a2a' : '#54412d'; g.fillRect(px, py, P, P); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(px, py, 1.5, P); continue; }
      g.fillStyle = safe ? th.safe : (L.shade[i] > 0.5 ? th.a : th.b); g.fillRect(px, py, P, P);
      for (let k = 0; k < 5; k++) { g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${R() * 0.25})` : `rgba(255,255,255,${R() * 0.04})`; g.fillRect(px + R() * P, py + R() * P, R() * 3 + 1, R() * 3 + 1); }
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(px, py, P, 1); g.fillRect(px, py, 1, P);
    }
    const s = P / T;
    for (const d of L.details) {
      if (d.k === 0) { g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(d.x * s, d.y * s, d.r * s * 1.5, d.r * s, d.a, 0, TAU); g.fill(); }
      else if (d.k === 1) { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(d.x * s, d.y * s); g.lineTo((d.x + Math.cos(d.a) * d.r * 1.5) * s, (d.y + Math.sin(d.a) * d.r * 1.5) * s); g.lineTo((d.x + Math.cos(d.a + 0.6) * d.r * 2.5) * s, (d.y + Math.sin(d.a + 0.6) * d.r * 2.5) * s); g.stroke(); }
    }
    if (L.endRoom) { g.save(); g.fillStyle = 'rgba(125,255,176,.35)'; g.font = `700 ${P * 1.1}px "IBM Plex Mono", monospace`; g.textAlign = 'center'; g.fillText('SAFE HOUSE', (L.endRoom.cx + 0.5) * P, (L.endRoom.cy + 0.5) * P + P * 0.4); g.restore(); }
  });
}
function makeProp(p) {
  const g = new THREE.Group(), w = p.w, d = p.h;
  g.position.set(p.x + w / 2, 0, p.y + d / 2);
  const hor = w >= d;
  const c = p.col;
  if (p.type === 'car') {
    const L2 = hor ? w : d, Wd = hor ? d : w;
    const body = lam(c), glass = lam(0x111820), tire = lam(0x111111);
    const inner = new THREE.Group(); g.add(inner); if (!hor) inner.rotation.y = Math.PI / 2;
    part(body, L2 * 0.92, 0.62, Wd * 0.84, 0, 0.5, 0, inner, true);
    part(glass, L2 * 0.5, 0.42, Wd * 0.76, -L2 * 0.05, 1.02, 0, inner, true);
    part(body, L2 * 0.42, 0.06, Wd * 0.74, -L2 * 0.05, 1.25, 0, inner);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const t = new THREE.Mesh(CYL, tire); t.scale.set(0.3, 0.2, 0.3); t.rotation.x = Math.PI / 2; t.position.set(sx * L2 * 0.3, 0.3, sz * Wd * 0.42); inner.add(t); }
    if (p.s > 0.5) part(lam(0xffe8a0, { emissive: 0x332200 }), 0.05, 0.1, 0.18, L2 * 0.46, 0.6, Wd * 0.25, inner);
  } else if (p.type === 'dumpster') {
    part(lam(c), w * 0.92, 1.25, d * 0.85, 0, 0.62, 0, g, true); part(lam(shade(c, -0.4)), w * 0.94, 0.06, d * 0.87, 0, 1.27, 0, g);
  } else if (p.type === 'crate') {
    const m = new THREE.Mesh(BOX, lam(0xffffff, { map: crateTex })); m.scale.set(0.85, 0.85, 0.85); m.position.y = 0.425; m.rotation.y = p.s; m.castShadow = m.receiveShadow = true; g.add(m);
  } else if (p.type === 'barrel' || p.type === 'generator') {
    if (p.type === 'barrel') { const m = new THREE.Mesh(CYL, lam(c)); m.scale.set(0.36, 1, 0.36); m.position.y = 0.5; m.castShadow = m.receiveShadow = true; g.add(m); const r1 = new THREE.Mesh(CYL, lam(shade(c, -0.35))); r1.scale.set(0.37, 0.05, 0.37); r1.position.y = 0.3; g.add(r1); const r2 = r1.clone(); r2.position.y = 0.72; g.add(r2); }
    else { part(lam(0x3a3a3a), 0.9, 0.9, 0.7, 0, 0.45, 0, g, true); part(lam(c), 0.8, 0.5, 0.72, 0, 0.55, 0, g); const led = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: 0xff3030 })); led.scale.setScalar(0.05); led.position.set(0.3, 0.95, 0.3); g.add(led); g.userData.led = led; R3.generator = g; }
  } else if (p.type === 'panel') {
    const steel = std(0x5a5f66, 0.45, 0.6), dark = std(0x1c1e21, 0.6, 0.2);
    part(steel, 0.62, 1.5, 0.36, 0, 0.75, 0, g, true); part(dark, 0.5, 0.7, 0.02, 0, 1.0, 0.19, g);
    const stripe = canvasTex(64, 16, (x) => { for (let i = -1; i < 9; i++) { x.fillStyle = i % 2 ? '#111' : '#d8b020'; x.beginPath(); x.moveTo(i * 8, 16); x.lineTo(i * 8 + 8, 0); x.lineTo(i * 8 + 16, 0); x.lineTo(i * 8 + 8, 16); x.fill(); } });
    const st = new THREE.Mesh(BOX, lam(0xffffff, { map: stripe })); st.scale.set(0.64, 0.12, 0.38); st.position.y = 0.2; g.add(st);
    part(std(0x3a3f45, 0.4, 0.7), 0.06, 0.25, 0.06, 0.18, 0.95, 0.22, g).rotation.x = -0.4;
    if (p.ev && p.ev.kind === 'fuse') { part(std(0x222222, 0.5, 0.2), 0.14, 0.2, 0.04, -0.12, 1.15, 0.2, g); }
    const led = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: 0xff3030 })); led.scale.setScalar(0.04); led.position.set(-0.18, 1.38, 0.2); g.add(led); g.userData.led = led;
    if (p.ev) p.ev.mesh = g;
  } else if (p.type === 'pipe') {
    const m = new THREE.Mesh(CYL, lam(c)); m.scale.set(0.36, hor ? w : d, 0.36); m.rotation[hor ? 'z' : 'x'] = Math.PI / 2; m.position.y = 0.4; m.castShadow = m.receiveShadow = true; g.add(m);
    const j = new THREE.Mesh(CYL, lam(shade(c, -0.3))); j.scale.set(0.42, 0.15, 0.42); j.rotation[hor ? 'z' : 'x'] = Math.PI / 2; j.position.y = 0.4; g.add(j);
  } else if (p.type === 'stall') {
    part(lam(0x5a4030), w * 0.9, 1.0, d * 0.5, 0, 0.5, d * 0.18, g, true);
    const stripe = canvasTex(64, 16, (x) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#e9e3d6' : c; x.fillRect(i * 8, 0, 8, 16); } });
    const roof = new THREE.Mesh(BOX, new THREE.MeshLambertMaterial({ map: stripe })); roof.scale.set(w * 0.98, 0.08, d * 0.98); roof.position.y = 2.3; roof.rotation.x = 0.15; roof.castShadow = true; g.add(roof);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(lam(0x2a2a2a), 0.07, 2.3, 0.07, sx * w * 0.44, 1.15, sz * d * 0.44, g);
  } else if (p.type === 'container') {
    const cor = canvasTex(128, 32, (x) => { x.fillStyle = c; x.fillRect(0, 0, 128, 32); for (let i = 0; i < 128; i += 8) { x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(i, 0, 3, 32); } x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(0, 28, 128, 4); });
    const m = new THREE.Mesh(BOX, new THREE.MeshLambertMaterial({ map: cor })); m.scale.set(w * 0.96, 2.6, d * 0.96); m.position.y = 1.3; m.castShadow = m.receiveShadow = true; g.add(m);
  }
  return g;
}
const COIN_MAT = sharedMat(new THREE.MeshLambertMaterial({ color: 0xffc83a, emissive: 0x6a4a00 }));
function pickupMesh(type) {
  const g = new THREE.Group();
  const em = (c, e) => lam(c, { emissive: e });
  if (type === 'note') { const pg = part(em(0xe9e0c8, 0x4a463a), 0.3, 0.01, 0.4, 0, 0, 0, g); pg.rotation.x = 0.5; part(em(0x2a2a40, 0x000000), 0.2, 0.012, 0.02, 0, 0.005, -0.05, pg); }
  else if (type === 'keep' || type === 'pinned') { const pg = part(em(0xf6e4e4, 0x5a3a40), 0.28, 0.01, 0.34, 0, 0, 0, g); pg.rotation.x = 0.5; const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xff6a9a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); h.scale.set(0.5, 0.5, 1); g.add(h); }
  else if (type === 'letter') { part(em(0xf3ead8, 0x4a4030), 0.42, 0.02, 0.28, 0, 0, 0, g); part(em(0xb0203a, 0x400010), 0.07, 0.03, 0.07, 0, 0.012, 0.02, g); const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffb070, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); h.scale.set(0.8, 0.8, 1); g.add(h); }
  else if (type === 'medkit') { part(em(0xe9e3d6, 0x333333), 0.42, 0.28, 0.2, 0, 0, 0, g); part(em(0xc2402f, 0x400000), 0.08, 0.2, 0.21, 0, 0, 0, g); part(em(0xc2402f, 0x400000), 0.24, 0.07, 0.21, 0, 0, 0, g); }
  else if (type === 'ammo') { part(em(0x4a5a3a, 0x111a0a), 0.5, 0.28, 0.3, 0, 0, 0, g); part(em(0xc9a227, 0x403000), 0.4, 0.06, 0.2, 0, 0.17, 0, g); }
  else if (type === 'firebomb') { const b = new THREE.Mesh(CYL, em(0x6a8a3a, 0x1a2a0a)); b.scale.set(0.1, 0.3, 0.1); g.add(b); const n = new THREE.Mesh(CYL, em(0x6a8a3a, 0x1a2a0a)); n.scale.set(0.04, 0.14, 0.04); n.position.y = 0.2; g.add(n); const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffa030, blending: THREE.AdditiveBlending, depthWrite: false })); f.scale.set(0.25, 0.25, 1); f.position.y = 0.32; g.add(f); }
  else if (type === 'fuse') { const b = new THREE.Mesh(CYL, em(0xe9e3d6, 0x2a2a2a)); b.scale.set(0.07, 0.3, 0.07); b.rotation.z = Math.PI / 2; g.add(b); for (const sx of [-1, 1]) { const c2 = new THREE.Mesh(CYL, std(0xc9a227, 0.3, 0.9, { emissive: 0x302000 })); c2.scale.set(0.08, 0.06, 0.08); c2.rotation.z = Math.PI / 2; c2.position.x = sx * 0.17; g.add(c2); } }
  else if (type === 'coin') { const c = new THREE.Mesh(CYL, COIN_MAT); c.scale.set(0.11, 0.025, 0.11); c.rotation.z = Math.PI / 2; g.add(c); }
  else if (type === 'bandage') { const b = new THREE.Mesh(CYL, em(0xe9e3d6, 0x2a2a2a)); b.scale.set(0.12, 0.12, 0.12); b.rotation.z = Math.PI / 2; g.add(b); part(em(0xc2402f, 0x300000), 0.13, 0.03, 0.25, 0, 0, 0, g); }
  else if (type === 'adrenaline') { const b = new THREE.Mesh(CYL, em(0xffe06a, 0x5a4a00)); b.scale.set(0.05, 0.34, 0.05); b.rotation.z = Math.PI / 2; g.add(b); part(em(0xaaaaaa, 0x222222), 0.18, 0.012, 0.012, -0.26, 0, 0, g); part(em(0x333333, 0), 0.03, 0.12, 0.12, 0.18, 0, 0, g); }
  else {
    const ACC = { shotgun: 0x7a5a35, carbine: 0x3d4a30, smg: 0x2f3a4a, autoshotgun: 0x8a3a2a, rifle: 0x6b4a2b, launcher: 0xd0602a, revolver: 0xb08a3a, pistol: 0x555a60 };
    const dark = em(0x2a2a2a, 0x111111), acc = em(ACC[type] || 0x3d4a30, 0x151008);
    const sideW = WEAPONS[type] && WEAPONS[type].side, len = sideW ? 0.4 : type === 'rifle' ? 1.1 : type === 'smg' ? 0.6 : 0.9;
    part(dark, len, 0.08, 0.08, 0, 0, 0, g); part(acc, len * 0.33, 0.12, 0.1, len * 0.35, -0.02, 0, g); if (!sideW) part(acc, 0.22, 0.1, 0.1, -0.15, -0.01, 0, g);
    if (type === 'carbine' || type === 'smg' || type === 'autoshotgun') part(dark, 0.07, 0.18, 0.07, 0.05, -0.12, 0, g);
    if (type === 'launcher') { const t2 = new THREE.Mesh(CYL, acc); t2.scale.set(0.09, 0.8, 0.09); t2.rotation.z = Math.PI / 2; g.add(t2); }
    if (sideW) part(acc, 0.08, 0.16, 0.07, -0.12, -0.1, 0, g);
  }
  if (type === 'coin') { const holder = new THREE.Group(); holder.add(g); g.position.y = 0.3; holder.userData.spin = g; holder.userData.coin = true; return holder; }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 24), new THREE.MeshBasicMaterial({ color: type === 'keep' || type === 'pinned' || type === 'letter' ? 0xff8fb4 : type === 'note' ? 0xe9e0c8 : type === 'medkit' || type === 'bandage' ? 0x7dffb0 : type === 'adrenaline' || type === 'fuse' ? 0xffe06a : type === 'ammo' ? 0xc9a227 : type === 'firebomb' ? 0xffa030 : 0xe9e3d6, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.userData.ring = true;
  const holder = new THREE.Group(); holder.add(g); g.position.y = 0.55; holder.add(ring); ring.position.y = 0.02;
  holder.userData.spin = g;
  return holder;
}
function refreshPickup(p) {
  if (p.mesh) { R3.scene.remove(p.mesh); }
  p.mesh = pickupMesh(p.type); p.mesh.position.set(p.x * K, 0, p.y * K); R3.scene.add(p.mesh);
}
function removePickup(i) { const p = S.L.pickups[i]; if (p.mesh) R3.scene.remove(p.mesh); S.L.pickups.splice(i, 1); }

function buildMinimap() {
  const L = S.L, s = 4, c = document.createElement('canvas'); c.width = L.GW * s; c.height = L.GH * s;
  const g = c.getContext('2d');
  for (let y = 0; y < L.GH; y++) for (let x = 0; x < L.GW; x++) {
    const v = L.grid[y * L.GW + x]; if (v === 1) continue;
    const safe = (L.startRoom && inRect(L.startRoom, x, y)) || (L.endRoom && inRect(L.endRoom, x, y));
    g.fillStyle = v === 5 ? '#10263a' : v === 4 ? '#c9a227' : v === 2 ? '#4a4d52' : safe ? '#2f6a45' : '#2a2e34';
    g.fillRect(x * s, y * s, s, s);
  }
  R3.mini = c;
}

function buildScene() {
  if (R3.scene) disposeScene(R3.scene);
  const L = S.L, C = S.C, th = C.theme;
  const sc = new THREE.Scene(); R3.scene = sc;
  R3.generator = null;
  const bg = C.finale ? 0x060912 : 0x020305;
  sc.background = new THREE.Color(bg);
  sc.fog = new THREE.FogExp2(bg, C.fog * 1.3);
  R3.amb = new THREE.AmbientLight(0x8890b0, C.amb); sc.add(R3.amb);
  R3.hemi = new THREE.HemisphereLight(0x6a7aa0, 0x1a1410, C.finale ? 0.22 : 0.08); sc.add(R3.hemi);
  // floor
  const floorMat = GFX_HIGH ? detailMat({ map: floorTexture(L), normalMap: GROUND.normalMap, roughnessMap: GROUND.roughnessMap, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.9, 0.9) }, new THREE.Vector2(L.GW / 2, L.GH / 2)) : new THREE.MeshLambertMaterial({ map: floorTexture(L) });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L.GW, L.GH), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(L.GW / 2, 0, L.GH / 2); floor.receiveShadow = true; sc.add(floor);
  // walls
  const wallVar = (x, y) => { if (L.secret && inRect(L.secret.box, x, y)) return 0; const h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ C.seed) >>> 0, r = h % 100; return r < 6 ? 1 : r < 8 ? 2 : r < 10 ? 3 : r < 12 ? 4 : 0; };
  const wallCount = [0, 0, 0, 0, 0];
  for (let y = 0; y < L.GH; y++) for (let x = 0; x < L.GW; x++) { const i = y * L.GW + x; if (L.grid[i] === 1 && L.edge[i]) wallCount[wallVar(x, y)]++; }
  const wallGeo = new THREE.BoxGeometry(1, WALL_H, 1), m4 = new THREE.Matrix4();
  const wallMeshes = [0, 1, 2, 3, 4].map(v => {
    if (!wallCount[v]) return null;
    let mat;
    if (GFX_HIGH) { const ws = wallSet(th.wallTop, v, C.seed * 3 + v); mat = new THREE.MeshStandardMaterial({ map: ws.map, normalMap: ws.normalMap, roughness: 0.88, metalness: 0, normalScale: new THREE.Vector2(1.2, 1.2) }); }
    else mat = new THREE.MeshLambertMaterial({ map: wallSet(th.wallTop, v, C.seed * 3 + v).map });
    const im = new THREE.InstancedMesh(wallGeo, mat, wallCount[v]); im.count = 0; im.castShadow = im.receiveShadow = true; sc.add(im); return im;
  });
  for (let y = 0; y < L.GH; y++) for (let x = 0; x < L.GW; x++) { const i = y * L.GW + x; if (L.grid[i] === 1 && L.edge[i]) { const im = wallMeshes[wallVar(x, y)]; m4.makeTranslation(x + 0.5, WALL_H / 2, y + 0.5); im.setMatrixAt(im.count++, m4); } }
  if (C.ceiling) { const ce = new THREE.Mesh(new THREE.PlaneGeometry(L.GW, L.GH), GFX_HIGH ? detailMat({ color: 0x1c2223, normalMap: GROUND.normalMap, roughnessMap: GROUND.roughnessMap, roughness: 1, metalness: 0 }, new THREE.Vector2(L.GW / 2, L.GH / 2)) : lam(0x161b1c)); ce.rotation.x = Math.PI / 2; ce.position.set(L.GW / 2, WALL_H, L.GH / 2); sc.add(ce); }
  // props
  L.props.forEach(p => sc.add(makeProp(p)));
  // lamps (visible bulbs) + pooled point lights
  for (const l of L.lights) {
    const bulb = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: l.col })); bulb.scale.setScalar(0.11);
    bulb.position.set(l.x * K, C.ceiling ? WALL_H - 0.2 : 2.8, l.y * K); sc.add(bulb);
    if (!C.ceiling) {
      const shadeM = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 10, 1, true), lam(0x222222, { side: THREE.DoubleSide })); shadeM.position.set(l.x * K, 2.92, l.y * K); sc.add(shadeM);
      if (C.finale || S.ch === 0) { const pole = new THREE.Mesh(CYL, lam(0x2a2a2a)); pole.scale.set(0.05, 2.9, 0.05); pole.position.set(l.x * K + 0.0, 1.45, l.y * K - 0.3); sc.add(pole); }
    }
    l.bulb = bulb;
  }
  R3.lamps = [];
  for (let i = 0; i < 7; i++) { const pl = new THREE.PointLight(0xffffff, 0, 9, 1.4); sc.add(pl); R3.lamps.push(pl); }
  R3.fireLights = [];
  for (let i = 0; i < 3; i++) { const pl = new THREE.PointLight(0xff8a30, 0, 10, 1.3); sc.add(pl); R3.fireLights.push(pl); }
  R3.muzzle = new THREE.PointLight(0xffc870, 0, 12, 1.4); sc.add(R3.muzzle);
  // gate
  const bar = lam(0x8a8f96), sign = lam(0xc9a227, { emissive: 0x201800 });
  const gateMeshes = tiles => tiles.map(i => {
      const gx = i % L.GW, gy = i / L.GW | 0, gg = new THREE.Group(); gg.position.set(gx + 0.5, 0, gy + 0.5);
      for (let b = 0; b < 5; b++) { const m = new THREE.Mesh(CYL, bar); m.scale.set(0.035, 2.6, 0.035); m.position.set(0, 1.3, -0.4 + b * 0.2); m.castShadow = true; gg.add(m); }
      part(bar, 0.06, 0.06, 1, 0, 0.4, 0, gg); part(bar, 0.06, 0.06, 1, 0, 2.3, 0, gg); part(sign, 0.04, 0.3, 0.5, -0.05, 1.3, 0, gg);
      sc.add(gg); return gg; });
  R3.gate = L.gate ? gateMeshes(L.gate.tiles) : [];
  // shutters, flesh walls and trap doors for the room set pieces
  const shutTex = canvasTex(64, 128, (x) => { x.fillStyle = '#6a6f75'; x.fillRect(0, 0, 64, 128); for (let i = 0; i < 128; i += 8) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, i, 64, 2); x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(0, i + 2, 64, 1); } for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(70,35,15,${Math.random() * 0.5})`; x.fillRect(Math.random() * 64, Math.random() * 128, Math.random() * 10 + 2, Math.random() * 20 + 3); } x.fillStyle = 'rgba(80,6,4,.7)'; x.fillRect(20, 60, 4, 50); });
  const shutMat = std(0xffffff, 0.55, 0.5, { map: shutTex });
  (L.events || []).forEach(e => {
    const tiles = e.kind === 'trap' ? e.inTiles.concat(e.outTiles) : e.tiles; if (!tiles || !tiles.length) return;
    e.meshes = tiles.map(i => {
      const gx = i % L.GW, gy = i / L.GW | 0, gg = new THREE.Group(); gg.position.set(gx + 0.5, 0, gy + 0.5);
      if (e.kind === 'nest') {
        const fm = fleshMat('#5a1a16');
        for (let k = 0; k < 7; k++) { const c = cap(fm, rr(0.14, 0.28), rr(1.6, 3.2), rr(0.14, 0.28), 0, rr(0.8, 1.6), rr(-0.45, 0.45), gg); c.rotation.x = rr(-0.5, 0.5); c.rotation.z = rr(-0.3, 0.3); }
        for (let k = 0; k < 4; k++) ball(SPORE_MAT, rr(0.06, 0.12), rr(0.06, 0.12), rr(0.06, 0.12), rr(-0.15, 0.15), rr(0.3, 2.4), rr(-0.4, 0.4), gg);
      } else {
        const m = new THREE.Mesh(BOX, shutMat); m.scale.set(0.3, WALL_H, 1); m.position.y = WALL_H / 2; m.castShadow = m.receiveShadow = true; gg.add(m);
      }
      gg.visible = e.kind !== 'trap'; sc.add(gg); return gg;
    });
  });
  R3.bossGate = L.bossGate ? gateMeshes(L.bossGate.tiles) : [];
  R3.secretDoor = []; R3.candles = null; R3.secretLight = null;
  if (L.secret) {
    const sr = L.secret.room, dm = std(0x3a2418, 0.7, 0.05), metal = std(0x22262a, 0.4, 0.8);
    const door = new THREE.Group(); door.position.set(7, 0, 29.9);
    part(dm, 2, 2.6, 0.12, 0, 1.3, 0, door); part(metal, 2.1, 0.12, 0.16, 0, 2.66, 0, door);
    for (const x of [-0.5, 0.5]) part(std(0x2e1c12, 0.8, 0), 0.8, 2.2, 0.14, x, 1.2, 0, door);
    const pad = new THREE.Group(); pad.position.set(1.25, 1.35, 0.12); door.add(pad);
    part(metal, 0.22, 0.32, 0.05, 0, 0, 0, pad);
    const led = part(new THREE.MeshBasicMaterial({ color: 0xff3050 }), 0.05, 0.03, 0.02, 0, 0.11, 0.03, pad);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) part(std(0x8a9096, 0.4, 0.6), 0.04, 0.04, 0.02, -0.06 + c * 0.06, 0.04 - r * 0.06, 0.03, pad);
    sc.add(door); R3.secretDoor = [door]; R3.secretLed = led;
    // inside: a table, candles, rose petals
    const table = new THREE.Group(); table.position.set(7, 0, 23.55); part(std(0x5a3a22, 0.6, 0), 1.2, 0.06, 0.6, 0, 0.72, 0, table);
    for (const [x, z] of [[-0.5, -0.24], [0.5, -0.24], [-0.5, 0.24], [0.5, 0.24]]) part(std(0x3a2414, 0.7, 0), 0.06, 0.72, 0.06, x, 0.36, z, table); sc.add(table);
    R3.candles = [];
    const wax = lam(0xefe6d2, { emissive: 0x3a3020 });
    [[5.4, 23.4], [8.6, 23.4], [5.4, 28.4], [8.6, 28.4], [6.3, 23.55], [7.7, 23.55], [5.5, 26], [8.5, 26]].forEach(([x, z], i) => {
      const h = i >= 4 && i < 6 ? 0.12 : 0.22 + (i % 3) * 0.08, y0 = i >= 4 && i < 6 ? 0.75 : 0;
      const cnd = new THREE.Mesh(CYL, wax); cnd.scale.set(0.05, h, 0.05); cnd.position.set(x, y0 + h / 2, z); sc.add(cnd);
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffb050, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      fl.scale.set(0.18, 0.28, 1); fl.position.set(x, y0 + h + 0.08, z); fl.userData.base = fl.position.y; sc.add(fl); R3.candles.push(fl);
    });
    const petal = lam(0x8a1028, { emissive: 0x200008 });
    for (let i = 0; i < 40; i++) { const pm = new THREE.Mesh(new THREE.CircleGeometry(0.035 + Math.random() * 0.02, 6), petal); pm.rotation.x = -Math.PI / 2; pm.rotation.z = Math.random() * 6; const a = Math.random() * TAU, rr2 = 0.6 + Math.random() * 1.1; pm.position.set(7 + Math.cos(a) * rr2 * 0.9, 0.012, 26 + Math.sin(a) * rr2 * 1.3); sc.add(pm); }
    R3.secretLight = new THREE.PointLight(0xffa860, 0, 5, 1.6); R3.secretLight.position.set(7, 1.2, 25.5); sc.add(R3.secretLight);
  }
  // finale set pieces
  R3.watcher = null; S.watch = null;
  if (GFX_HIGH) sc.add(DUST);
  R3.beam = null; R3.boat = null; R3.lantern = null;
  if (L.lighthouse) {
    const stripes = canvasTex(64, 256, (g) => { g.fillStyle = '#e2ddd0'; g.fillRect(0, 0, 64, 256); g.fillStyle = '#a8322a'; for (let i = 0; i < 4; i++) g.fillRect(0, 20 + i * 64, 64, 30); });
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.7, 16, 28), new THREE.MeshLambertMaterial({ map: stripes }));
    tower.position.set(L.lighthouse.x * K, 8, L.lighthouse.y * K); tower.castShadow = true; tower.receiveShadow = true; sc.add(tower);
    const gallery = new THREE.Mesh(CYL, lam(0x222222)); gallery.scale.set(2.5, 0.25, 2.5); gallery.position.set(L.lighthouse.x * K, 16.1, L.lighthouse.y * K); sc.add(gallery);
    R3.lantern = new THREE.Mesh(CYL, new THREE.MeshBasicMaterial({ color: 0x3a3426 })); R3.lantern.scale.set(1.4, 2, 1.4); R3.lantern.position.set(L.lighthouse.x * K, 17.2, L.lighthouse.y * K); sc.add(R3.lantern);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.4, 16), lam(0x6a1a14)); roof.position.set(L.lighthouse.x * K, 18.9, L.lighthouse.y * K); sc.add(roof);
    const door = part(lam(0x2a1a10), 1.0, 2.1, 0.1, L.lighthouse.x * K, 1.05, L.lighthouse.y * K + 2.62, sc);
    const pivot = new THREE.Group(); pivot.position.set(L.lighthouse.x * K, 17.2, L.lighthouse.y * K); sc.add(pivot);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(7, 90, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cone.rotation.z = Math.PI / 2; cone.position.x = 45; pivot.add(cone); pivot.rotation.z = -0.12; pivot.visible = false; R3.beam = pivot;
    // ferry
    const boat = new THREE.Group();
    part(lam(0xe8e2d2), 4.5, 2.2, 14, 0, 0.6, 0, boat, true); part(lam(0x1f3a5a), 4.6, 0.4, 14.1, 0, 1.6, 0, boat); part(lam(0xc9c2b0), 3.6, 2, 7, 0, 2.8, 1, boat, true);
    for (let i = -2; i <= 3; i++) for (const sx of [-1, 1]) part(new THREE.MeshBasicMaterial({ color: 0xffd696 }), 0.05, 0.5, 0.7, sx * 1.82, 2.9, i * 1.1, boat);
    part(lam(0xa8322a), 0.9, 1.6, 0.9, 0, 4.4, 2, boat);
    const bl = new THREE.PointLight(0xffd696, 1.2, 14, 1.2); bl.position.set(0, 4, -3); boat.add(bl);
    boat.position.set((L.dock.x + L.dock.w / 2) * 1, -0.5, L.dock.y + L.dock.h + 9); boat.visible = false; sc.add(boat); R3.boat = boat;
  }
  if (C.stars) {
    const pts = new Float32Array(600 * 3); for (let i = 0; i < 600; i++) { const a = Math.random() * TAU, e = Math.random() * 1.2 + 0.15, r = 120; pts[i * 3] = L.GW / 2 + Math.cos(a) * Math.cos(e) * r; pts[i * 3 + 1] = Math.sin(e) * r; pts[i * 3 + 2] = L.GH / 2 + Math.sin(a) * Math.cos(e) * r; }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    sc.add(new THREE.Points(gg, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 0.6, fog: false, sizeAttenuation: true })));
    const moon = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: 0xf2ecd8, fog: false })); moon.scale.setScalar(3.5); moon.position.set(L.GW / 2 + 60, 50, L.GH / 2 - 80); sc.add(moon);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), new THREE.MeshLambertMaterial({ color: 0x08131d })); water.rotation.x = -Math.PI / 2; water.position.set(L.GW / 2, -0.05, L.GH + 90); sc.add(water);
  }
  // rings for objectives
  R3.ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.05, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffd76f, transparent: true, opacity: 0.8 }));
  R3.ring.rotation.x = Math.PI / 2; R3.ring.visible = false; sc.add(R3.ring);
  R3.escape = null;
  if (L.escape) { R3.escape = new THREE.Mesh(new THREE.PlaneGeometry(L.escape.w, L.escape.h), new THREE.MeshBasicMaterial({ color: 0xffd696, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false })); R3.escape.rotation.x = -Math.PI / 2; R3.escape.position.set(L.escape.x + L.escape.w / 2, 0.03, L.escape.y + L.escape.h / 2); R3.escape.visible = false; sc.add(R3.escape); }
  // pickups
  L.pickups.forEach(p => refreshPickup(p));
  // dynamic pools
  R3.decals = []; R3.decalN = 0;
  scatterCorpses(sc);
  const pg = new THREE.BufferGeometry();
  R3.pPos = new Float32Array(1000 * 3); R3.pCol = new Float32Array(1000 * 3);
  pg.setAttribute('position', new THREE.BufferAttribute(R3.pPos, 3)); pg.setAttribute('color', new THREE.BufferAttribute(R3.pCol, 3));
  R3.points = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.06, vertexColors: true, sizeAttenuation: true, depthWrite: false }));
  R3.points.frustumCulled = false; sc.add(R3.points);
  const tg = new THREE.BufferGeometry(); R3.tPos = new Float32Array(80 * 6); tg.setAttribute('position', new THREE.BufferAttribute(R3.tPos, 3));
  R3.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.75 }));
  R3.tracers.frustumCulled = false; sc.add(R3.tracers);
  R3.fx = [];
  buildMinimap();
  sc.add(camera);
}
function addDecalMesh(kind, x, y, r) {
  if (!R3.scene) return;
  let m;
  if (R3.decals.length >= 160) { m = R3.decals.shift(); m.material = DECAL_MAT[kind]; }
  else { m = new THREE.Mesh(CIRC, DECAL_MAT[kind]); m.rotation.x = -Math.PI / 2; R3.scene.add(m); }
  m.scale.set(r * K * (kind === 'pool' ? 1.2 : 1), r * K * (kind === 'pool' ? 0.8 : 1), 1);
  m.rotation.z = Math.random() * TAU;
  m.position.set(x * K, 0.01 + (R3.decalN++ % 40) * 0.0005, y * K);
  R3.decals.push(m);
}

// ---------------------------------------------------------------- 3D: zombies
const SKIN = { runner: '#8a8f78', crawler: '#77806a', riot: '#7a866a', firebug: '#8a6a4a', common: '#7f8c6c', leaper: '#6b7a72', sporeback: '#8b8f48', howler: '#b8a6ac', juggernaut: '#7e6a60' };
const CLOTH = { riot: '#1e2a36', firebug: '#4a2e1c', leaper: '#252c33', sporeback: '#5a5e30', howler: '#4e4248', juggernaut: '#4a3a34' };
const FIREBUG_MAT = sharedMat(std(0xc06a2a, 0.4, 0, { emissive: 0x7a2600 }));
const SPORE_MAT = sharedMat(std(0xc9cf5a, 0.35, 0, { emissive: 0x2a2a00 }));
// Detailed procedural zombie: capsule limbs with elbows/knees, a skull with a hanging jaw, sockets, teeth, claws,
// torn clothes over exposed flesh. Rig groups (body/head/arms/legs) keep the same names the animation uses.
function makeNestMesh(z) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const skin = fleshMat('#6a2620'), cloth = fleshMat('#3a1210'), pants = std(0x8a1a10, 0.3, 0, { emissive: 0x300402 });
  for (let i = 0; i < 12; i++) { const a = rr(0, TAU), d = rr(0.2, 0.75); ball(i < 6 ? skin : cloth, rr(0.3, 0.55), rr(0.25, 0.5), rr(0.3, 0.55), Math.cos(a) * d, rr(0.1, 0.4), Math.sin(a) * d, body, true); }
  const sac = ball(pants, 0.5, 0.65, 0.5, 0, 0.9, 0, body, true);
  for (let i = 0; i < 14; i++) { const a = rr(0, TAU), y = rr(0.5, 1.4); ball(SPORE_MAT, rr(0.05, 0.11), rr(0.05, 0.11), rr(0.05, 0.11), Math.cos(a) * 0.45, y, Math.sin(a) * 0.45, body); }
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + rr(-0.2, 0.2), t2 = cap(cloth, 0.12, rr(1.2, 2.2), 0.12, Math.cos(a) * 0.9, 0.06, Math.sin(a) * 0.9, body); t2.rotation.z = Math.PI / 2; t2.rotation.y = -a; }
  for (let i = 0; i < 5; i++) { const b = cap(BONE_MAT, 0.05, rr(0.3, 0.6), 0.05, rr(-0.5, 0.5), rr(0.4, 0.9), rr(-0.5, 0.5), body); b.rotation.set(rr(-1, 1), 0, rr(-1, 1)); }
  const head = new THREE.Group(), armL = new THREE.Group(), armR = new THREE.Group(), legL = new THREE.Group(), legR = new THREE.Group(); body.add(head, armL, armR, legL, legR);
  legL.userData.knee = new THREE.Group(); legR.userData.knee = new THREE.Group();
  return { g, body, head, jaw: null, tilt: 0, armL, armR, legL, legR, sac, mats: [skin, cloth, pants], em: -1 };
}
// only the bigger body parts cast shadows: teeth, claws and ribs were doubling the draw calls for no visible gain
function makeZombieMesh(z) {
  const m = buildZombieMesh(z);
  m.g.traverse(o => { if (o.isMesh && o.castShadow) o.castShadow = Math.max(o.scale.x, o.scale.y, o.scale.z) >= 0.22; });
  mergeStatic(m);
  return m;
}
// bake the non-animated pieces of each body part into one mesh per material (a zombie went from ~35 draw calls to ~12)
const _mm = new THREE.Matrix4(), _mn = new THREE.Matrix3(), _mv = new THREE.Vector3();
function mergeStatic(m) {
  const keep = new Set(); Object.values(m).forEach(v => { if (v && v.isObject3D) keep.add(v); });
  m.g.traverse(o => { if (o.userData && o.userData.knee) keep.add(o.userData.knee); });
  const groups = []; m.g.traverse(o => { if (o.isGroup || o === m.g) groups.push(o); });
  for (const par of groups) {
    const buckets = new Map();
    for (const c of par.children) {
      if (!c.isMesh || c.isInstancedMesh || c.children.length || keep.has(c) || !c.geometry.index || !c.geometry.attributes.uv) continue;
      const key = c.material.uuid + (c.castShadow ? 's' : '') + (c.receiveShadow ? 'r' : '');
      if (!buckets.has(key)) buckets.set(key, []); buckets.get(key).push(c);
    }
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      let nv = 0, ni = 0; list.forEach(c => { nv += c.geometry.attributes.position.count; ni += c.geometry.index.count; });
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
      let vo = 0, io = 0;
      for (const c of list) {
        c.updateMatrix(); _mm.copy(c.matrix); _mn.getNormalMatrix(_mm);
        const gp = c.geometry.attributes.position, gn = c.geometry.attributes.normal, gu = c.geometry.attributes.uv, gi = c.geometry.index;
        for (let i = 0; i < gp.count; i++) {
          _mv.fromBufferAttribute(gp, i).applyMatrix4(_mm); pos.set([_mv.x, _mv.y, _mv.z], (vo + i) * 3);
          _mv.fromBufferAttribute(gn, i).applyMatrix3(_mn).normalize(); nor.set([_mv.x, _mv.y, _mv.z], (vo + i) * 3);
          uv[(vo + i) * 2] = gu.getX(i); uv[(vo + i) * 2 + 1] = gu.getY(i);
        }
        for (let i = 0; i < gi.count; i++) idx[io + i] = gi.getX(i) + vo;
        vo += gp.count; io += gi.count; par.remove(c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere(); geo.userData.merged = true;
      const mesh = new THREE.Mesh(geo, list[0].material); mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow; par.add(mesh);
    }
  }
}
function buildZombieMesh(z) {
  if (z.type === 'nest') return makeNestMesh(z);
  const t = z.type, g = new THREE.Group(); g.rotation.order = 'YXZ';
  const cm = COMMONS.has(t), plain = t === 'common' || t === 'runner' || t === 'crawler';
  const skin = fleshMat(SKIN[t]), cloth = clothMat(z.boss ? z.boss.cloth : plain ? z.col : CLOTH[t]), pants = clothMat(cm ? pick(['#2a2f3a', '#3a3328', '#23272b', '#41392f', '#2e3a2a']) : '#22262a');
  const body = new THREE.Group(); g.add(body);
  const thin = t === 'howler' ? 0.75 : t === 'runner' ? 0.88 : 1, bulk = t === 'juggernaut' ? 1.7 : 1;
  // legs: thigh, knee, shin, foot
  const mkLeg = sx => {
    const leg = new THREE.Group(); leg.position.set(sx * 0.12, 0.9, 0); body.add(leg);
    cap(pants, 0.17 * thin * bulk, 0.5, 0.18 * thin * bulk, 0, -0.22, 0, leg);
    const knee = new THREE.Group(); knee.position.set(0, -0.45, 0); leg.add(knee); knee.rotation.x = 0.12;
    cap(Math.random() < 0.3 && cm ? skin : pants, 0.13 * thin * bulk, 0.46, 0.14 * thin * bulk, 0, -0.2, 0, knee);
    const foot = ball(cm && Math.random() < 0.4 ? skin : lam(0x1a1816), 0.07 * bulk, 0.05, 0.13 * bulk, 0, -0.42, 0.05, knee, true);
    leg.userData.knee = knee; return leg;
  };
  const legL = mkLeg(-1), legR = mkLeg(1);
  ball(pants, 0.2 * thin * bulk, 0.13, 0.15 * bulk, 0, 0.93, 0, body, true);
  // torso: flesh core with a torn shirt over the top, slumped and asymmetric
  const torso = new THREE.Group(); torso.position.set(0, 1.25, 0); body.add(torso);
  cap(skin, 0.42 * thin, 0.68, 0.26, 0, -0.02, 0, torso);
  const shirt = cap(cloth, 0.47 * thin, 0.5, 0.3, 0, 0.1, 0, torso);
  if (plain && Math.random() < 0.5) { shirt.scale.y *= 0.75; shirt.position.y = 0.16; }
  if (plain && Math.random() < 0.45) { // ribs showing through a torn chest
    for (let i = 0; i < 4; i++) { const r = part(BONE_MAT, 0.16, 0.018, 0.03, rr(-0.08, 0.08), -0.12 + i * 0.055, 0.125, torso); r.rotation.z = rr(-0.25, 0.25); }
    part(SOCKET_MAT, 0.2, 0.22, 0.01, 0, -0.04, 0.12, torso);
  }
  // neck + head (skull, brow, sockets, glowing pupils, nose cavity, hanging jaw with teeth)
  cap(skin, 0.1, 0.16, 0.1, 0, 1.6, 0, body);
  const head = new THREE.Group(); head.position.set(0, 1.62, 0.03); body.add(head);
  ball(t === 'leaper' ? cloth : skin, 0.13, 0.15, 0.15, 0, 0.15, 0, head, true);
  ball(skin, 0.125, 0.05, 0.06, 0, 0.18, 0.1, head); // brow ridge
  const eyeM = cm && t !== 'firebug' ? EYE_MAT.common : EYE_MAT.special;
  for (const sx of [-1, 1]) { ball(SOCKET_MAT, 0.042, 0.034, 0.02, sx * 0.055, 0.145, 0.128, head); ball(eyeM, 0.013, 0.013, 0.01, sx * 0.055, 0.145, 0.142, head); }
  ball(SOCKET_MAT, 0.018, 0.028, 0.01, 0, 0.095, 0.15, head);
  const jaw = new THREE.Group(); jaw.position.set(0, 0.07, 0.03); head.add(jaw);
  if (t !== 'leaper' && t !== 'riot') {
    ball(skin, 0.095, 0.04, 0.1, 0, -0.03, 0.04, jaw);
    part(TOOTH_MAT, 0.11, 0.022, 0.012, 0, 0.0, 0.125, jaw); part(TOOTH_MAT, 0.11, 0.02, 0.012, 0, 0.065 - 0.07, 0.132, head).position.y = 0.06;
    part(SOCKET_MAT, 0.1, 0.03, 0.01, 0, 0.035, 0.135, head);
    if (Math.random() < 0.6) part(BLOOD_MAT, 0.05, rr(0.08, 0.2), 0.01, rr(-0.03, 0.03), -0.08, 0.12, jaw);
  }
  if (plain && Math.random() < 0.55) { const hair = lam(pick([0x1a1410, 0x2a2018, 0x3a3020, 0x111111])); ball(hair, 0.135, 0.09, 0.14, 0, 0.23, -0.02, head); }
  if (t === 'leaper') ball(cloth, 0.16, 0.18, 0.17, 0, 0.17, -0.02, head); // hood
  const tilt = rr(-0.25, 0.25);
  // arms: shoulder, elbow, forearm, hand with claws
  const armLen = t === 'howler' ? 1.3 : 1, armW = (t === 'juggernaut' ? 1.9 : t === 'howler' ? 0.7 : 1);
  const mkArm = sx => {
    const arm = new THREE.Group(); arm.position.set(sx * 0.3 * (t === 'juggernaut' ? 1.4 : 1) * (thin < 1 ? 0.9 : 1), 1.5 - rr(0, 0.05), 0); body.add(arm);
    ball(plain ? skin : cloth, 0.08 * armW, 0.08 * armW, 0.08 * armW, 0, 0, 0, arm);
    cap(plain && Math.random() < 0.6 ? skin : cloth, 0.11 * armW, 0.34 * armLen, 0.11 * armW, 0, -0.16 * armLen, 0, arm);
    const fore = new THREE.Group(); fore.position.set(0, -0.32 * armLen, 0); arm.add(fore); fore.rotation.x = -0.35;
    cap(skin, 0.09 * armW, 0.32 * armLen, 0.09 * armW, 0, -0.15 * armLen, 0, fore);
    const hand = new THREE.Group(); hand.position.set(0, -0.32 * armLen, 0); fore.add(hand);
    ball(skin, 0.05 * armW, 0.06 * armW, 0.03 * armW, 0, -0.03, 0, hand);
    for (let f = 0; f < 4; f++) { const c = part(t === 'howler' || t === 'leaper' ? BONE_MAT : skin, 0.012 * armW, (t === 'howler' ? 0.14 : 0.08) * armW, 0.014 * armW, (f - 1.5) * 0.022 * armW, -0.1 * armW, 0.01, hand); c.rotation.x = 0.35; }
    arm.userData.fore = fore; return arm;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  if (cm && Math.random() < 0.12) { armL.userData.fore.visible = false; part(BLOOD_MAT, 0.08, 0.04, 0.08, 0, -0.33, 0, armL); } // missing forearm
  // type details
  if (t === 'riot') {
    const blk = std(0x15191e, 0.75, 0.05), vis = std(0x1a2228, 0.45, 0.1);
    ball(blk, 0.155, 0.16, 0.165, 0, 0.18, -0.005, head, true); part(vis, 0.24, 0.1, 0.02, 0, 0.14, 0.16, head);
    cap(blk, 0.52, 0.5, 0.34, 0, 0.06, 0, torso); part(lam(0x7a766a), 0.3, 0.06, 0.01, 0, 0.1, 0.172, torso);
    for (const sx of [-1, 1]) { const pad = ball(blk, 0.11, 0.07, 0.11, sx * 0.31, 1.52, 0, body); pad.castShadow = true; }
  }
  if (t === 'firebug') {
    torso.scale.set(1.25, 1.05, 1.3);
    for (let i = 0; i < 10; i++) { const a = rr(-1.2, 1.2); ball(FIREBUG_MAT, rr(0.04, 0.07), rr(0.04, 0.07), rr(0.03, 0.05), Math.sin(a) * 0.22, rr(-0.25, 0.25), Math.cos(a) * 0.17, torso); }
  }
  if (t === 'crawler') { legL.visible = legR.visible = false; part(BLOOD_MAT, 0.36, 0.08, 0.22, 0, 0.92, 0, body); for (let i = 0; i < 3; i++) { const sp = cap(BONE_MAT, 0.03, rr(0.15, 0.3), 0.03, rr(-0.1, 0.1), 0.86, rr(-0.05, 0.05), body); sp.rotation.z = rr(-0.6, 0.6); } }
  if (t === 'runner') torso.scale.set(0.9, 1, 0.9);
  if (t === 'sporeback') {
    torso.scale.set(1.65, 1.15, 2);
    for (let i = 0; i < 12; i++) { const a = rr(0, TAU); ball(SPORE_MAT, rr(0.07, 0.15), rr(0.07, 0.15), rr(0.07, 0.15), Math.cos(a) * 0.38, rr(1.0, 1.6), Math.sin(a) * 0.28 - 0.05, body); }
  }
  if (t === 'howler') { torso.scale.set(0.8, 1.1, 0.8); head.scale.set(0.9, 1.15, 0.9); jaw.scale.set(1, 1.6, 1); }
  if (t === 'juggernaut') {
    torso.scale.set(1.6, 1.15, 1.6); head.scale.setScalar(0.85); head.position.z = 0.12; head.position.y = 1.55;
    for (const sx of [-1, 1]) { ball(BONE_MAT, 0.18, 0.08, 0.2, sx * 0.4, 1.62, 0, body, true); for (let i = 0; i < 3; i++) { const sp = cap(BONE_MAT, 0.05, 0.18, 0.05, sx * (0.25 + i * 0.07), 1.7, -0.1, body); sp.rotation.z = -sx * 0.5; } }
    for (let i = 0; i < 3; i++) part(BONE_MAT, 0.5, 0.05, 0.05, 0, 1.05 + i * 0.16, 0.22, body);
  }
  if (z.boss && z.boss.hat === 'top') { const hb = std(0x111111, 0.6, 0); const top = new THREE.Mesh(CYL, hb); top.scale.set(0.13, 0.3, 0.13); top.position.set(0, 0.42, 0); head.add(top); const brim = new THREE.Mesh(CYL, hb); brim.scale.set(0.22, 0.02, 0.22); brim.position.y = 0.28; head.add(brim); const band = new THREE.Mesh(CYL, std(0x8a1420, 0.5, 0)); band.scale.set(0.135, 0.05, 0.135); band.position.y = 0.32; head.add(band); }
  if (z.boss && z.boss.hat === 'hard') { const hh = std(0xe0b020, 0.35, 0.1); ball(hh, 0.16, 0.12, 0.17, 0, 0.25, 0, head, true); const brim = new THREE.Mesh(CYL, hh); brim.scale.set(0.2, 0.02, 0.21); brim.position.set(0, 0.24, 0.02); head.add(brim); }
  if (z.boss && z.boss.id === 'mother') { for (let i = 0; i < 18; i++) { const a = rr(0, TAU); ball(SPORE_MAT, rr(0.07, 0.17), rr(0.07, 0.17), rr(0.07, 0.17), Math.cos(a) * 0.42, rr(0.6, 1.7), Math.sin(a) * 0.32, body); } }
  g.scale.setScalar(z.sc || ZT[t].sc);
  return { g, body, head, jaw, tilt, armL, armR, legL, legR, mats: [skin, cloth, pants], em: -1 };
}
function animZombie(z, dt) {
  const m = z.m, P = S.P, g = m.g;
  if (z.type === 'nest') {
    g.position.set(z.x * K, 0, z.y * K); const b = 1 + Math.sin(z.anim * 2.2) * 0.05; m.body.scale.set(b, 1 + Math.sin(z.anim * 2.2 + 1) * 0.04, b); m.sac.scale.set(0.5 * b, 0.65 + Math.sin(z.anim * 4) * 0.05, 0.5 * b);
    const em = z.flash > 0 ? 2 : z.burn > 0 ? 1 : 0; if (em !== m.em) { m.em = em; const c = em === 2 ? 0x663322 : em === 1 ? 0x6a2200 : 0x000000; m.mats.slice(0, 2).forEach(mt => mt.emissive.setHex(c)); }
    return;
  }
  const sp = hyp(z.vx, z.vy), ph = z.anim * (3 + sp / 28);
  g.position.set(z.x * K, 0, z.y * K);
  g.rotation.y = Math.atan2(Math.cos(z.ang), Math.sin(z.ang));
  const walk = clamp(sp / 150, 0, 1);
  m.legL.rotation.x = Math.sin(ph) * 0.65 * walk; m.legR.rotation.x = -Math.sin(ph) * 0.65 * walk;
  let arm = z.state === 'chase' ? -1.35 + Math.sin(ph * 0.5) * 0.12 : -0.2 + Math.sin(z.anim) * 0.05;
  let armR = arm;
  if (z.atk > 0.6 && z.state === 'chase') { arm = -1.9; armR = -1.1; }
  m.body.rotation.x = 0; m.body.rotation.z = 0; m.head.rotation.x = 0; m.head.rotation.z = m.tilt || 0; z.lift = 0; g.position.y = 0;
  if (z.type === 'common' || z.type === 'riot' || z.type === 'firebug') { m.body.rotation.x = 0.12; m.head.rotation.z += Math.sin(z.anim * 0.7) * 0.2; }
  m.body.position.z = 0;
  if (z.type === 'runner') { m.body.rotation.x = 0.38; m.head.rotation.x = -0.3; if (z.state === 'chase') { arm = -0.4 + Math.sin(ph) * 0.9; armR = -0.4 - Math.sin(ph) * 0.9; } }
  if (z.type === 'crawler') { m.body.rotation.x = 1.38; m.body.position.z = -0.95; m.head.rotation.x = -1.1; g.position.y = 0.12; arm = -2.6 + Math.sin(ph) * 0.5; armR = -2.6 - Math.sin(ph) * 0.5; }
  if (z.type === 'leaper') {
    m.body.rotation.x = z.sub === 'crouch' ? 0.95 : 0.5; arm = -1.2; armR = -1.2;
    if (z.sub === 'leap') { const k = 1 - z.subT / 0.5; z.lift = Math.sin(clamp(k, 0, 1) * Math.PI) * 0.7; g.position.y = z.lift; m.body.rotation.x = 1.2; arm = armR = -2.6; }
    if (z.sub === 'pin') { g.position.set(P.x * K + Math.cos(P.ang) * 0.75, 0.15, P.y * K + Math.sin(P.ang) * 0.75); g.rotation.y = Math.atan2(-Math.cos(P.ang), -Math.sin(P.ang)); m.body.rotation.x = 0.9 + Math.sin(S.time * 25) * 0.08; arm = armR = -2.2 + Math.sin(S.time * 18) * 0.5; }
  }
  if (z.type === 'howler' && z.sub === 'scream') { arm = armR = -2.7 + Math.sin(S.time * 30) * 0.1; m.head.rotation.x = -0.6; }
  if (z.type === 'juggernaut') { if (z.sub === 'windup') { arm = armR = -2.5; m.body.rotation.x = -0.2; } if (z.sub === 'charge') { m.body.rotation.x = 0.45; arm = armR = -0.8; } }
  if (z.type === 'sporeback') { const s = 1 + Math.sin(z.anim * 4) * 0.04; m.body.scale.set(s, 1, s); }
  if (z.stun > 0) m.body.rotation.z = Math.sin(S.time * 20) * 0.15;
  if (z.shake) { g.position.x += rr(-0.03, 0.03); g.position.z += rr(-0.03, 0.03); }
  if (z.pose === 'sleep') { g.position.y = -0.74; m.body.rotation.x = -0.35; m.legL.rotation.x = m.legR.rotation.x = -1.45; m.legL.rotation.z = -0.15; m.legR.rotation.z = 0.15; m.head.rotation.x = 0.75 + Math.sin(z.anim * 0.4) * 0.04; arm = -0.3; armR = -0.15; }
  else if (z.pose === 'feed') { g.position.y = -0.42; m.body.rotation.x = 0.95; m.legL.rotation.x = m.legR.rotation.x = -1.3; m.head.rotation.x = 0.5 + Math.sin(z.anim * 9) * 0.12; arm = -1.1 + Math.sin(z.anim * 5) * 0.25; armR = -1.2 - Math.sin(z.anim * 5) * 0.25; }
  else { m.legL.rotation.z = m.legR.rotation.z = 0; }
  m.armL.rotation.x = arm; m.armR.rotation.x = armR + Math.sin(ph * 0.5 + 1) * 0.08;
  if (m.jaw) m.jaw.rotation.x = z.state === 'chase' ? 0.3 + Math.sin(z.anim * 7) * 0.22 + (z.atk > 0.6 ? 0.3 : 0) : 0.12 + Math.sin(z.anim * 0.8) * 0.05;
  m.legL.userData.knee.rotation.x = z.pose === 'feed' ? 1.6 : z.pose === 'sleep' ? 0.25 : 0.12 + Math.max(0, -Math.sin(ph)) * 0.7 * walk; m.legR.userData.knee.rotation.x = z.pose === 'feed' ? 1.6 : z.pose === 'sleep' ? 0.5 : 0.12 + Math.max(0, Math.sin(ph)) * 0.7 * walk;
  if (z.pose === 'feed' && m.jaw) m.jaw.rotation.x = 0.2 + Math.abs(Math.sin(z.anim * 9)) * 0.4;
  if (z.state === 'chase') { z.twitch = (z.twitch || 0) - dt; if (z.twitch < -rr(0.8, 3)) z.twitch = 0.12; if (z.twitch > 0) { m.head.rotation.z += rr(-0.5, 0.5); m.head.rotation.y = rr(-0.4, 0.4); } else m.head.rotation.y = 0; }
  const em = z.flash > 0 ? 2 : z.burn > 0 ? 1 : 0;
  if (em !== m.em) { m.em = em; const c = em === 2 ? 0x663322 : em === 1 ? 0x6a2200 : 0x000000; m.mats.forEach(mt => mt.emissive.setHex(c)); }
}
function disposeZombieMesh(m) { R3.scene.remove(m.g); m.g.traverse(o => { if (o.geometry && o.geometry.userData.merged) o.geometry.dispose(); }); m.mats.forEach(mt => mt.dispose()); m.g.traverse(o => { if (o.material && !o.material.shared && !m.mats.includes(o.material)) o.material.dispose(); }); }

// ---------------------------------------------------------------- 3D: post-processing (film grain, glow, grading, hurt distortion)
POST.init = () => {
  if (!GFX_HIGH || !renderer.capabilities.isWebGL2) return;
  const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  POST.rt = new THREE.WebGLRenderTarget(1, 1, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: 4 });
  POST.mat = new THREE.ShaderMaterial({
    uniforms: { tD: { value: POST.rt.texture }, tB: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uHurt: { value: 0 }, uLow: { value: 0 }, uFear: { value: 0 }, uBloom: { value: 0.9 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tD, tB; uniform vec2 uRes; uniform float uTime, uHurt, uLow, uFear, uBloom; varying vec2 vUv;
      float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 c = vUv - 0.5; float r2 = dot(c, c);
        float wob = uFear * 0.0035 * sin(uTime * 2.3 + vUv.y * 9.0);
        vec2 uv = 0.5 + c * (1.0 - 0.05 * r2) + vec2(wob, 0.0);
        vec2 ca = c * (0.0035 + uHurt * 0.022 + uFear * 0.006) * (0.3 + r2 * 3.0);
        vec3 col = vec3(texture2D(tD, uv + ca).r, texture2D(tD, uv).g, texture2D(tD, uv - ca).b);
        col += texture2D(tB, uv).rgb * uBloom;
        col *= 1.15; col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
        col = linearToOutputTexel(vec4(col, 1.0)).rgb;
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(l), col, 0.8 - uLow * 0.6);
        col += vec3(-0.01, 0.006, 0.02) * (1.0 - smoothstep(0.0, 0.45, l));
        col *= mix(vec3(1.0), vec3(1.06, 1.0, 0.9), smoothstep(0.3, 0.9, l));
        col = clamp((col - 0.5) * 1.1 + 0.5, 0.0, 1.0);
        col.r += uLow * 0.09 * (0.5 + 0.5 * sin(uTime * 6.0)) * clamp(r2 * 4.0, 0.0, 1.0);
        col *= 1.0 - r2 * 0.6;
        float n = rnd(vUv * uRes + fract(uTime * 7.31) * 113.0) - 0.5;
        col += n * (0.08 - l * 0.035);
        col *= 0.985 + 0.015 * rnd(vec2(floor(uTime * 24.0), 1.7));
        gl_FragColor = vec4(col, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  // soft glow: bright parts are cut out at quarter size and blurred
  const ty = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
  POST.b1 = new THREE.WebGLRenderTarget(1, 1, { type: ty }); POST.b2 = new THREE.WebGLRenderTarget(1, 1, { type: ty });
  const vs = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  POST.thr = new THREE.ShaderMaterial({ uniforms: { tD: { value: POST.rt.texture }, px: { value: new THREE.Vector2() } }, vertexShader: vs, depthTest: false, depthWrite: false,
    fragmentShader: 'uniform sampler2D tD; uniform vec2 px; varying vec2 vUv; void main() { vec3 c = texture2D(tD, vUv + px * vec2(-1.0, -1.0)).rgb + texture2D(tD, vUv + px * vec2(1.0, -1.0)).rgb + texture2D(tD, vUv + px * vec2(-1.0, 1.0)).rgb + texture2D(tD, vUv + px).rgb; c *= 0.25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.55, 1.2, l), 1.0); }' });
  POST.blur = new THREE.ShaderMaterial({ uniforms: { tD: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: vs, depthTest: false, depthWrite: false,
    fragmentShader: 'uniform sampler2D tD; uniform vec2 dir; varying vec2 vUv; void main() { vec3 c = texture2D(tD, vUv).rgb * 0.2270; c += (texture2D(tD, vUv + dir * 1.3846).rgb + texture2D(tD, vUv - dir * 1.3846).rgb) * 0.3162; c += (texture2D(tD, vUv + dir * 3.2308).rgb + texture2D(tD, vUv - dir * 3.2308).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }' });
  POST.scene = new THREE.Scene(); POST.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), POST.mat); q.frustumCulled = false; POST.scene.add(q); POST.quad = q;
  POST.pass = (mat, target) => { q.material = mat; renderer.setRenderTarget(target); renderer.render(POST.scene, POST.cam); };
  POST.finish = () => {
    POST.pass(POST.thr, POST.b1);
    for (let i = 0; i < 2; i++) {
      POST.blur.uniforms.tD.value = POST.b1.texture; POST.blur.uniforms.dir.value.set((1 + i) / POST.b1.width, 0); POST.pass(POST.blur, POST.b2);
      POST.blur.uniforms.tD.value = POST.b2.texture; POST.blur.uniforms.dir.value.set(0, (1 + i) / POST.b1.height); POST.pass(POST.blur, POST.b1);
    }
    POST.mat.uniforms.tB.value = POST.b1.texture; POST.pass(POST.mat, null);
  };
  POST.resize = () => { const pr = renderer.getPixelRatio(), w = Math.max(1, Math.round(W * pr)), h = Math.max(1, Math.round(H * pr)); POST.rt.setSize(w, h); POST.mat.uniforms.uRes.value.set(w, h);
    POST.b1.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); POST.b2.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); POST.thr.uniforms.px.value.set(1 / w, 1 / h); };
  POST.resize();
};
POST.init();
// dust drifting in the flashlight beam (only visible inside the cone)
const DUST = (() => {
  const n = 600, pos = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pos[i] = Math.random() * 12;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.shared = true;
  const mat = new THREE.ShaderMaterial({
    uniforms: { camPos: { value: new THREE.Vector3() }, camDir: { value: new THREE.Vector3() }, uTime: { value: 0 }, uTex: { value: softTex }, uI: { value: 1 }, uScale: { value: 1 } },
    vertexShader: `uniform vec3 camPos, camDir; uniform float uTime, uScale; varying float vA;
      void main() {
        vec3 p = position + vec3(sin(uTime * 0.13 + position.y) * 0.5, -uTime * 0.04, cos(uTime * 0.11 + position.x) * 0.5);
        vec3 w = camPos + mod(p - camPos + 6.0, 12.0) - 6.0;
        vec3 d = w - camPos; float dist = length(d);
        vA = smoothstep(0.9, 0.975, dot(d / dist, camDir)) * smoothstep(8.0, 2.0, dist) * smoothstep(0.4, 1.0, dist);
        vec4 mv = viewMatrix * vec4(w, 1.0); gl_PointSize = uScale * 26.0 / -mv.z; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'uniform sampler2D uTex; uniform float uI; varying float vA; void main() { float a = texture2D(uTex, gl_PointCoord).a * vA * 0.32 * uI; if (a < 0.003) discard; gl_FragColor = vec4(1.0, 0.92, 0.78, a); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  mat.shared = true;
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; return pts;
})();
// bodies of the people who didn't make it
function makeCorpse(sc, x, y, rot) {
  const m = makeZombieMesh({ type: 'common', col: pick(ZT.common.col) }), g = m.g;
  g.rotation.y = rot == null ? rr(0, TAU) : rot; g.rotation.x = Math.random() < 0.5 ? -Math.PI / 2 : Math.PI / 2; g.position.set(x * K, 0.14, y * K);
  m.armL.rotation.x = rr(-3, -0.3); m.armR.rotation.x = rr(-3, -0.3); m.armL.rotation.z = rr(-0.6, 0.2); m.legL.rotation.z = rr(-0.3, 0); m.legR.rotation.z = rr(0, 0.3);
  if (m.jaw) m.jaw.rotation.x = 0.5;
  g.traverse(o => { o.castShadow = false; if (o.material === EYE_MAT.common || o.material === EYE_MAT.special) o.visible = false; });
  sc.add(g); addDecalMesh('pool', x + rr(-10, 10), y + rr(-10, 10), rr(24, 40));
}
function scatterCorpses(sc) {
  S.Z.forEach(z => { if (z.pose === 'feed') { const a = z.ang; makeCorpse(sc, z.x + Math.cos(a) * 30, z.y + Math.sin(a) * 30, a + Math.PI / 2); } });
  const L = S.L, n = S.C.finale ? 10 : Math.min(16, (L.rooms || []).length * 2);
  const ok = i => { const x = i % L.GW, y = i / L.GW | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (gridAt(L, x + dx, y + dy) !== 0) return false;
    if ((L.startRoom && inRect(L.startRoom, x, y)) || (L.endRoom && inRect(L.endRoom, x, y)) || (L.secret && inRect(L.secret.box, x, y))) return false; return hyp((x + 0.5) * T - L.start.x, (y + 0.5) * T - L.start.y) > 7 * T; };
  for (let k = 0, tries = 0; k < n && tries < 400; tries++) {
    const i = L.floorTiles[Math.random() * L.floorTiles.length | 0]; if (!ok(i)) continue; k++;
    const x = (i % L.GW + 0.5) * T, y = ((i / L.GW | 0) + 0.5) * T;
    makeCorpse(sc, x, y);
  }
}
// "the watcher": a still figure at the end of a corridor that is gone when you look straight at it
function updateWatcher(dt) {
  const P = S.P, L = S.L;
  if (!R3.watcher) {
    const g = new THREE.Group(), blk = new THREE.MeshBasicMaterial({ color: 0x020202 }), eye = new THREE.MeshBasicMaterial({ color: 0xff2a10 });
    cap(blk, 0.3, 0.95, 0.2, 0, 1.35, 0, g, false); ball(blk, 0.12, 0.15, 0.13, 0, 2.02, 0.02, g); cap(blk, 0.1, 0.95, 0.1, -0.11, 0.48, 0, g, false); cap(blk, 0.1, 0.95, 0.1, 0.11, 0.48, 0, g, false);
    cap(blk, 0.07, 1.15, 0.07, -0.24, 1.15, 0, g, false); cap(blk, 0.07, 1.15, 0.07, 0.24, 1.15, 0, g, false);
    ball(eye, 0.016, 0.01, 0.01, -0.045, 2.04, 0.13, g); ball(eye, 0.016, 0.01, 0.01, 0.045, 2.04, 0.13, g);
    g.visible = false; R3.scene.add(g); R3.watcher = g;
  }
  const w = S.watch, g = R3.watcher;
  if (!w) {
    S.watchT = (S.watchT == null ? rr(30, 60) : S.watchT) - dt;
    if (S.watchT > 0) return;
    S.watchT = rr(50, 110);
    if (S.boss || S.dir.queue > 0 || S.Z.some(z => z.state === 'chase' && hyp(z.x - P.x, z.y - P.y) < 500)) return;
    for (let i = 0; i < 60; i++) {
      const idx = L.floorTiles[Math.random() * L.floorTiles.length | 0], x = (idx % L.GW + 0.5) * T, y = ((idx / L.GW | 0) + 0.5) * T, d = hyp(x - P.x, y - P.y);
      if (d < 9 * T || d > 20 * T || Math.abs(angDiff(P.ang, Math.atan2(y - P.y, x - P.x))) > 0.6 || !los(P.x, P.y, x, y)) continue;
      S.watch = { x, y, t: 0, look: 0 }; g.visible = true; g.position.set(x * K, 0, y * K);
      const a = Math.atan2(P.y - y, P.x - x); g.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)); return;
    }
    return;
  }
  w.t += dt;
  const d = hyp(w.x - P.x, w.y - P.y), a = Math.abs(angDiff(P.ang, Math.atan2(w.y - P.y, w.x - P.x)));
  if (a < 0.14) w.look += dt;
  if (d < 6 * T || w.look > 0.4 || w.t > 8 || (w.t > 1 && !los(P.x, P.y, w.x, w.y))) {
    if (w.look > 0.4 || d < 6 * T) { SFX.whisper(); S.flick = 0.45; if (Math.random() < 0.35) SFX.distantScream(); }
    S.watch = null; g.visible = false;
  }
}

// ---------------------------------------------------------------- 3D: per-frame
const _v = new THREE.Vector3();
let lastRender = performance.now();
function render() {
  const now = performance.now(), dt = Math.min(0.05, (now - lastRender) / 1000); lastRender = now;
  const P = S.P, L = S.L, sc = R3.scene, C = S.C;
  // camera
  const bob = P.moving ? Math.abs(Math.sin(P.step * Math.PI / 0.9)) * (P.sprint ? 0.06 : 0.035) : 0;
  const sh = S.shake * 0.006;
  camera.position.set(P.x * K + rr(-sh, sh), EYE + bob + rr(-sh, sh) - (P.pinnedBy ? 1.0 : 0), P.y * K + rr(-sh, sh));
  camera.rotation.y = Math.atan2(-Math.cos(P.ang), -Math.sin(P.ang));
  camera.rotation.x = P.pitch + P.kick * 0.02;
  camera.rotation.z = rr(-sh, sh) * 0.3 + (P.pinnedBy ? Math.sin(S.time * 20) * 0.04 : 0);
  const fx = Math.cos(P.ang), fz = Math.sin(P.ang);
  // atmosphere
  let amb = C.amb * 0.55;
  if (L.lighthouse && S.ev.state !== 'reach') amb += 0.05;
  if (S.ev.state === 'escape') { amb += 0.35 * S.boat; sc.fog.color.setRGB(0.024 + 0.25 * S.boat, 0.035 + 0.14 * S.boat, 0.07 + 0.08 * S.boat); sc.background.copy(sc.fog.color); R3.hemi.intensity = 0.22 + 0.5 * S.boat; }
  R3.amb.intensity = amb;
  S.blackout = Math.max(0, S.blackout - dt); S.flick = Math.max(0, S.flick - dt);
  let fl0 = 1.45;
  if (S.flick > 0) fl0 *= Math.random() < 0.45 ? 0.05 : rr(0.4, 1);
  else if (S.boss || S.Z.some(z => z.type === 'howler' && z.sub === 'scream')) fl0 *= Math.random() < 0.06 ? 0.2 : 1;
  flashlight.intensity = S.P.lightOff ? 0 : fl0;
  for (const s2 of S.splats) s2.t -= dt; S.splats = S.splats.filter(s2 => s2.t > 0);
  // lamps: assign the nearest ones to the light pool
  S.lampT -= dt;
  if (S.lampT <= 0) { S.lampT = 0.25; R3.near = L.lights.map(l => ({ l, d: hyp(l.x - P.x, l.y - P.y) })).filter(o => o.d < 1100).sort((a, b) => a.d - b.d).slice(0, R3.lamps.length).map(o => o.l); }
  R3.lamps.forEach((pl, i) => {
    const l = R3.near && R3.near[i];
    if (!l) { pl.intensity = 0; return; }
    pl.color.set(l.col); pl.position.set(l.x * K, C.ceiling ? WALL_H - 0.4 : 2.6, l.y * K); pl.distance = l.r * K * 1.9;
    let a = l.safe ? 1.4 : 1.1; if ((l.f || l.x % 3 < 1.2) && Math.sin(S.time * 23 + l.x) > 0.6 && Math.random() < 0.6) a *= 0.15;
    if (S.blackout > 0 && !l.safe) a = Math.random() < 0.05 ? 0.6 : 0;
    if (l.off) a = 0;
    pl.intensity = a;
  });
  L.lights.forEach(l => { if (l.bulb) l.bulb.visible = !l.off; });
  // fires
  R3.fireLights.forEach((pl, i) => { const f = S.fires[i]; if (!f) { pl.intensity = 0; return; } pl.position.set(f.x * K, 0.8, f.y * K); pl.intensity = Math.min(1, f.t / 1.5) * (1.6 + Math.random() * 0.6); });
  // muzzle
  const fl = S.flashes.length > 0;
  R3.muzzle.intensity = fl ? 2.5 : 0;
  if (fl) R3.muzzle.position.set(P.x * K + fx * 0.8, EYE - 0.1, P.y * K + fz * 0.8);
  // zombies
  const zCut = Math.max(40, 2.1 / (S.C.fog * 1.3)) * T; // past this the fog hides them completely
  for (const z of S.Z) { if (!z.m) { z.m = makeZombieMesh(z); sc.add(z.m.g); } const far = !z.boss && hyp(z.x - P.x, z.y - P.y) > zCut; z.m.g.visible = !far; if (!far) animZombie(z, dt); }
  for (const z of S.corpses) {
    if (!z.m) { z.m = makeZombieMesh(z); sc.add(z.m.g); }
    if (z.type === 'nest') { z.deadT = (z.deadT || 0) + dt; const k = Math.max(0.35, 1 - z.deadT * 0.8); z.m.g.scale.set(1.1 - k * 0.1 + 0.1, k, 1.1 - k * 0.1 + 0.1); z.fallen = true; continue; }
    if (!z.fallen) { z.fallen = true; z.deadT = 0; z.m.g.visible = true; z.m.g.traverse(o => { if (o.isMesh) o.castShadow = false; }); z.m.g.position.set(z.x * K, 0, z.y * K); z.m.g.rotation.y = Math.atan2(Math.cos(z.fallA + Math.PI), Math.sin(z.fallA + Math.PI)); z.m.mats.forEach(mt => mt.emissive.setHex(0)); z.m.head.children.forEach(c => { if (c.material === EYE_MAT.common || c.material === EYE_MAT.special) c.visible = false; }); z.m.armL.rotation.x = -2.8; z.m.armR.rotation.x = -2.4; }
    if (z.deadT < 0.5) { z.deadT += dt; const k = Math.min(1, z.deadT / 0.4); z.m.g.rotation.x = -k * k * Math.PI / 2; z.m.g.position.y = 0.15 * ZT[z.type].sc * k; }
  }
  while (S.corpses.length > 28) { const z = S.corpses.shift(); if (z.m) disposeZombieMesh(z.m); }
  // pickups
  for (const p of L.pickups) if (p.mesh) {
    const sp = p.mesh.userData.spin;
    if (p.mesh.userData.coin) { sp.rotation.y += dt * 4; sp.position.y = 0.3 + Math.sin(S.time * 4 + p.x) * 0.05; p.mesh.position.set(p.x * K, 0, p.y * K); }
    else { sp.rotation.y += dt * 1.5; sp.position.y = 0.55 + Math.sin(S.time * 2.5 + p.x) * 0.06; }
  }
  // objective ring
  const ringAt = S.ev.state === 'pre' && L.lever ? L.lever : S.ev.state === 'reach' && L.beacon ? L.beacon : null;
  R3.ring.visible = !!ringAt;
  if (ringAt) { const k2 = (S.time % 1.4) / 1.4; R3.ring.position.set(ringAt.x * K, 0.05, ringAt.y * K + (L.beacon && ringAt === L.beacon ? 0.2 : 0)); R3.ring.scale.setScalar(0.8 + k2 * 1.2); R3.ring.material.opacity = 1 - k2; }
  if (R3.generator) R3.generator.userData.led.material.color.setHex(S.ev.state === 'pre' ? 0xff3030 : 0x40ff80);
  // gate
  (L.events || []).forEach(e => {
    if (!e.meshes) return;
    if (e.mesh && e.mesh.userData.led) e.mesh.userData.led.material.color.setHex(e.state === 'idle' ? 0xff3030 : e.state === 'active' ? (Math.sin(S.time * 12) > 0 ? 0xffc030 : 0x302000) : 0x40ff80);
    if (e.kind === 'trap') { const v = e.state === 'active'; e.meshes.forEach(g => g.visible = v); if (e.dirty) { e.dirty = false; buildMinimap(); } if (e.state === 'open') { e.meshes.forEach(g => sc.remove(g)); e.meshes = null; } return; }
    if ((e.kind === 'hold' || e.kind === 'fuse') && e.state === 'active') { const k = e.kind === 'hold' ? 1 - e.t / e.total : 1 - e.t / 5; e.meshes.forEach(g => { g.position.y = k * 0.9; g.position.x += rr(-0.004, 0.004); }); }
    if (e.state === 'open') { e.meshes.forEach(g => sc.remove(g)); e.meshes = null; buildMinimap(); }
  });
  if (L.gate && S.ev.state === 'open' && R3.gate.length) { R3.gate.forEach(g => sc.remove(g)); R3.gate = []; buildMinimap(); }
  if (R3.candles) { const tt = performance.now() / 1000; R3.candles.forEach((f, i) => { const k = 1 + Math.sin(tt * 13 + i * 2.1) * 0.08 + Math.sin(tt * 7.3 + i) * 0.06; f.scale.set(0.18 * k, 0.28 * k, 1); f.position.y = f.userData.base + Math.sin(tt * 9 + i) * 0.006; });
    if (R3.secretLight) R3.secretLight.intensity = L.secret.open ? 1.6 + Math.sin(tt * 11) * 0.15 + Math.sin(tt * 5.7) * 0.1 : 0; }
  if (L.bossGate && S.bossState === 'dead' && R3.bossGate.length) { R3.bossGate.forEach(g => sc.remove(g)); R3.bossGate = []; buildMinimap(); }
  // finale
  if (R3.beam) {
    const lit = S.ev.state !== 'reach';
    R3.beam.visible = lit; R3.beam.rotation.y += dt * 0.9;
    R3.lantern.material.color.setHex(lit ? 0xfff1c4 : 0x3a3426);
    if (S.boat > 0) { R3.boat.visible = true; R3.boat.position.z = L.dock.y + L.dock.h + 4 + 22 * (1 - S.boat); R3.boat.position.y = -0.5 + Math.sin(S.time) * 0.08; }
    if (R3.escape) { R3.escape.visible = S.ev.state === 'escape'; R3.escape.material.opacity = 0.15 + Math.sin(S.time * 5) * 0.08; }
  }
  // particles
  const np = Math.min(1000, S.parts.length), pc = new THREE.Color();
  for (let i = 0; i < np; i++) { const p = S.parts[i]; R3.pPos[i * 3] = p.x * K; R3.pPos[i * 3 + 1] = p.h; R3.pPos[i * 3 + 2] = p.y * K; pc.setHex(p.col); R3.pCol[i * 3] = pc.r; R3.pCol[i * 3 + 1] = pc.g; R3.pCol[i * 3 + 2] = pc.b; }
  R3.points.geometry.setDrawRange(0, np); R3.points.geometry.attributes.position.needsUpdate = true; R3.points.geometry.attributes.color.needsUpdate = true;
  // tracers start at the muzzle
  const nt = Math.min(80, S.tracers.length);
  const mx = P.x * K + fx * 0.55 - fz * 0.16, my = EYE - 0.14, mz = P.y * K + fz * 0.55 + fx * 0.16;
  for (let i = 0; i < nt; i++) { const t = S.tracers[i]; R3.tPos.set([mx, my, mz, t.x1 * K, t.h1, t.y1 * K], i * 6); }
  R3.tracers.geometry.setDrawRange(0, nt * 2); R3.tracers.geometry.attributes.position.needsUpdate = true;
  // fire, cloud and throw visuals
  syncFx(dt);
  // view model
  updateViewModel(dt);
  if (mode === 'play') updateWatcher(dt);
  if (GFX_HIGH) { const u = DUST.material.uniforms; u.camPos.value.copy(camera.position); camera.getWorldDirection(u.camDir.value); u.uTime.value = S.time; u.uI.value = flashlight.intensity / 1.45; u.uScale.value = H * renderer.getPixelRatio() / 720; }
  if (POST.rt) renderer.setRenderTarget(POST.rt);
  renderer.clear();
  renderer.render(sc, camera);
  renderer.clearDepth();
  if (!P.pinnedBy && mode === 'play' || mode === 'paused') renderer.render(vmScene, vmCamera);
  if (POST.rt) {
    renderer.setRenderTarget(null);
    const u = POST.mat.uniforms; u.uTime.value = S.time; u.uHurt.value = clamp(P.hurt, 0, 1); u.uLow.value = P.hp < 30 ? 1 - Math.max(0, P.hp) / 30 : 0;
    u.uFear.value = P.pinnedBy ? 1 : (S.boss && !S.boss.dead) ? 0.55 : S.watch ? 0.35 : 0;
    POST.finish();
  }
  drawHUD();
}
function syncFx(dt) {
  const sc = R3.scene;
  const live = new Set();
  const want = (obj, make) => { if (!obj._fx) { obj._fx = make(); obj._fx.forEach(s => sc.add(s)); R3.fx.push(obj); } live.add(obj); return obj._fx; };
  for (const f of S.fires) {
    const sp = want(f, () => Array.from({ length: 7 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: pick([0xff8a2a, 0xffb040, 0xff6020]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.userData.o = [rr(-1, 1), rr(-1, 1), rr(0.2, 1.1), rr(0, 9)]; return s; }));
    const a = Math.min(1, f.t / 1.5), r = f.r * K;
    sp.forEach(s => { const o = s.userData.o; s.position.set(f.x * K + o[0] * r * 0.6, o[2] + Math.sin(S.time * 7 + o[3]) * 0.15, f.y * K + o[1] * r * 0.6); const k = (1.3 + Math.sin(S.time * 11 + o[3]) * 0.3) * a; s.scale.set(k, k * 1.4, 1); s.material.opacity = 0.75 * a; });
  }
  for (const c of S.clouds) {
    const sp = want(c, () => Array.from({ length: 7 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0x9aae3a, depthWrite: false, transparent: true })); s.userData.o = [rr(-1, 1), rr(-1, 1), rr(0.3, 1.7), rr(0, 9)]; return s; }));
    const a = Math.min(1, c.t / 1.2, (c.dur - c.t) * 3 + 0.2), r = c.r * K;
    sp.forEach(s => { const o = s.userData.o; s.position.set(c.x * K + Math.cos(S.time * 0.5 + o[3]) * r * 0.45 + o[0] * r * 0.3, o[2], c.y * K + Math.sin(S.time * 0.4 + o[3]) * r * 0.45 + o[1] * r * 0.3); s.scale.set(r * 1.3, r * 1.1, 1); s.material.opacity = 0.42 * a; });
  }
  for (const gb of S.globs) {
    const sp = want(gb, () => { const m = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: 0xc9df3a })); m.scale.setScalar(0.22); return [m]; });
    const k = gb.t / gb.dur; sp[0].position.set((gb.x0 + (gb.x1 - gb.x0) * k) * K, 2.4 * (1 - k) + Math.sin(k * Math.PI) * 2.2, (gb.y0 + (gb.y1 - gb.y0) * k) * K);
  }
  for (const t of S.throws) {
    if (t.kind === 'nade') {
      const sp = want(t, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xff6a2a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); m.scale.set(0.5, 0.5, 1); return [m]; });
      const k = t.t / t.dur; sp[0].position.set((t.x0 + (t.x1 - t.x0) * k) * K, t.h0 + (t.h1 - t.h0) * k + Math.sin(k * Math.PI) * 0.25, (t.y0 + (t.y1 - t.y0) * k) * K);
      continue;
    }
    const sp = want(t, () => { const m = new THREE.Mesh(CYL, lam(0x6a8a3a)); m.scale.set(0.07, 0.22, 0.07); return [m]; });
    const k = t.t / t.dur, m = sp[0];
    m.position.set((t.x0 + (t.x1 - t.x0) * k) * K, 1.4 + Math.sin(k * Math.PI) * 1.4 - k * 1.3, (t.y0 + (t.y1 - t.y0) * k) * K); m.rotation.x += dt * 12;
  }
  R3.fx = R3.fx.filter(o => { if (live.has(o)) return true; o._fx.forEach(s => { sc.remove(s); if (s.material && !s.material.shared) s.material.dispose(); }); return false; });
}
function updateViewModel(dt) {
  const P = S.P;
  const showing = P.healT > 0 ? 'medkit' : P.weapon === 'melee' ? 'katana' : P.weapon === 'primary' && P.primary ? P.primary.type : (P.side || 'pistol');
  ['pistol', 'shotgun', 'carbine', 'smg', 'autoshotgun', 'rifle', 'launcher', 'revolver', 'medkit', 'katana'].forEach(k => VM[k].visible = k === showing);
  const g = VM[showing], base = g.userData.base;
  const bobT = P.step * Math.PI / 0.9;
  const bx = P.moving ? Math.sin(bobT) * 0.012 : 0, by = P.moving ? -Math.abs(Math.cos(bobT)) * 0.012 : Math.sin(S.time * 1.6) * 0.003;
  let x = base.x - 0.025 + bx, y = base.y + 0.02 + by, z = base.z + P.kick * 0.07, rx = P.kick * 0.18, ry = 0, rz = 0;
  if (P.reloadT > 0) { const w = curW(), k = 1 - P.reloadT / w.reload; const s = Math.sin(k * Math.PI); rx -= s * 0.7; y -= s * 0.12; rz += s * 0.4; }
  if (P.swapT > 0) y -= P.swapT * 0.7;
  if (P.sprint) { ry += 0.6; y -= 0.05; x -= 0.03; rx -= 0.15; }
  if (P.shoveAnim > 0) { const s = Math.sin(P.shoveAnim / 0.25 * Math.PI); z -= s * 0.18; rz -= s * 0.6; x -= s * 0.08; }
  if (P.healT > 0) { y += Math.sin(S.time * 8) * 0.01; }
  if (showing === 'katana' && P.fireCd > 0) { // diagonal slash, alternating direction each swing
    const c = clamp(1 - P.fireCd / KATANA.rate, 0, 1), dir = P.swing % 2 ? 1 : -1;
    const k = c < 0.38 ? 1 - (1 - c / 0.38) ** 3 : 1, back = c < 0.38 ? 0 : (c - 0.38) / 0.62, sw = (k * 2 - 1) * (1 - back) - back * 0;
    const amt = c < 0.06 ? -c / 0.06 : sw; // quick wind-up, fast cut, slow recovery
    const out = Math.sin(Math.min(1, c / 0.38) * Math.PI) * (1 - back);
    x -= amt * 0.16 * dir + 0.04 * out; y += amt * 0.06 - out * 0.04; z -= out * 0.12;
    rz += amt * 1.05 * dir; ry += amt * 0.5 * dir; rx -= out * 0.5;
  }
  g.position.set(x, y, z); g.rotation.set(rx, ry, rz);
  // moving parts
  const u = g.userData, w = curW(), cyc = P.fireCd > 0 && w.rate > 0 ? clamp(1 - P.fireCd / w.rate, 0, 1) : 1;
  const rk = P.reloadT > 0 ? 1 - P.reloadT / w.reload : -1;
  const shot = S.stats.shots !== VM.lastShots && showing !== 'medkit'; VM.lastShots = S.stats.shots;
  if (u.slide) u.slide.position.z = u.slideZ + (curMag() === 0 && !u.pump ? 1 : P.kick) * u.kickBack;
  if (u.mag) { let off = 0, vis = true; if (rk >= 0) { if (rk < 0.3) off = -rk / 0.3 * 0.18; else if (rk < 0.5) { vis = false; } else if (rk < 0.85) off = -(1 - (rk - 0.5) / 0.35) * 0.18; } u.mag.position.y = u.magY + off; u.mag.visible = vis; }
  if (u.pump) { const pk = Math.sin(clamp((cyc - 0.12) / 0.6, 0, 1) * Math.PI); u.pump.position.z = u.pumpZ + pk * 0.075; if (cyc > 0.35 && cyc < 0.6 && !u.ej) { u.ej = true; VM.eject(g); } if (cyc < 0.3) u.ej = false; }
  if (u.bolt) { const k = clamp((cyc - 0.1) / 0.7, 0, 1), up = Math.min(1, Math.sin(k * Math.PI) * 2.2), back = Math.max(0, Math.sin(k * Math.PI) * 2 - 1); u.bolt.rotation.z = up * 1.2; u.bolt.position.z = u.boltZ + back * 0.06; if (k > 0.45 && k < 0.7 && !u.ej) { u.ej = true; VM.eject(g); } if (k < 0.2) u.ej = false; }
  if (u.cyl) { VM.revA = (VM.revA || 0) + (shot ? 1 : 0); const tgt = VM.revA * Math.PI / 3; u.cyl.rotation.z += (tgt - u.cyl.rotation.z) * Math.min(1, dt * 18); u.hammer.rotation.x = cyc < 0.5 ? 0 : -0.5 * (cyc - 0.5) * 2; u.cyl.position.x = rk >= 0 ? -Math.sin(rk * Math.PI) * 0.045 : 0; }
  if (u.brk) u.brk.rotation.x = rk >= 0 ? Math.sin(rk * Math.PI) * 0.65 : 0;
  if (shot && !u.pump && !u.bolt) VM.eject(g);
  for (const sh of VM.shells) { if (sh.t <= 0) continue; sh.t -= dt; sh.v.y -= 5 * dt; sh.m.position.addScaledVector(sh.v, dt); sh.m.rotation.x += sh.s.x * dt; sh.m.rotation.y += sh.s.y * dt; sh.m.rotation.z += sh.s.z * dt; if (sh.t <= 0) sh.m.visible = false; }
  const fl = S.flashes.length > 0 && P.healT <= 0;
  VM.flash.visible = fl; vmFlashLight.intensity = fl ? 3 : 0;
  if (fl) { _v.copy(g.userData.muzzle); g.localToWorld(_v); VM.flash.position.copy(_v); const s = rr(0.25, 0.42); VM.flash.scale.set(s, s, 1); VM.flash.material.rotation = rr(0, TAU); }
}

// ---------------------------------------------------------------- HUD
const FUI = '"IBM Plex Mono", ui-monospace, Menlo, monospace', FDISP = '"Anton", Impact, sans-serif';
const GRAIN = (() => { const g = document.createElement('canvas'); g.width = g.height = 128; const x = g.getContext('2d'), im = x.createImageData(128, 128); for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255 | 0; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } x.putImageData(im, 0, 0); return hctx.createPattern(g, 'repeat'); })();
// on-screen control list (H toggles) and the first-run tutorial tips
const KEY_HINTS = [['W A S D', 'move'], ['Shift', 'sprint'], ['Left click', 'shoot / slash'], ['Right click', 'shove'], ['R', 'reload'], ['1 2 3', 'pistol · gun · katana'],
  ['F', 'flashlight'], ['E', 'use / pick up'], ['Q', 'med kit'], ['X', 'adrenaline'], ['G', 'firebomb'], ['Esc', 'pause'], ['H', 'hide this list']];
const TIPS = [
  'Move with W A S D and look around with the mouse.',
  'Left click shoots. Press R to reload.',
  'Press 3 to draw your katana. Left click slashes everything in front of you, and it makes almost no noise.',
  'Press F to switch your flashlight off. In the dark, sleeping zombies are less likely to spot you.',
  'Right click shoves zombies back. E picks things up and works switches.',
  'Q uses a med kit. The control list is on the left; press H to hide or show it.',
];
function drawKeyHints(c, m) {
  if (S.noteShow) return;
  if (!S.showKeys) { c.textAlign = 'left'; c.font = `600 11px ${FUI}`; c.fillStyle = 'rgba(233,227,214,.45)'; c.fillText('H  ·  show controls', m, H - m - 96); return; }
  c.textAlign = 'left'; c.font = `600 11px ${FUI}`;
  const lh = 17, top = H - m - 96 - KEY_HINTS.length * lh, kw = 92;
  c.fillStyle = 'rgba(8,9,12,.55)'; c.fillRect(m - 10, top - 16, 250, KEY_HINTS.length * lh + 12);
  KEY_HINTS.forEach(([k, v], i) => { const y = top + i * lh; c.fillStyle = '#f2a03d'; c.fillText(k, m, y); c.fillStyle = '#cfc8b8'; c.fillText(v, m + kw, y); });
}
function drawTips(c) {
  if (!S.tips || !S.tips.length) return;
  const tp = S.tips[0]; const a = clamp(Math.min(tp.t / 0.5, (6 - tp.t) / 0.4), 0, 1);
  c.save(); c.globalAlpha = a; c.font = `600 16px ${FUI}`; c.textAlign = 'center';
  const lines = wrapText(c, tp.text, Math.min(620, W - 120)), bw = Math.min(680, W - 80), bh = 24 + lines.length * 24, by = H * 0.17;
  c.fillStyle = 'rgba(8,9,12,.82)'; c.fillRect(W / 2 - bw / 2, by, bw, bh); c.fillStyle = '#f2a03d'; c.fillRect(W / 2 - bw / 2, by, 4, bh);
  c.fillStyle = '#e9e3d6'; lines.forEach((ln, i) => c.fillText(ln, W / 2, by + 28 + i * 24));
  c.restore();
}
function drawHUD() {
  const P = S.P, L = S.L, c = hctx;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.clearRect(0, 0, W, H);
  const hurtA = Math.max(P.hurt * 0.6, P.hp < 30 ? 0.3 + Math.sin(S.time * 6) * 0.08 : 0);
  const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, hurtA > 0.01 ? `rgba(150,10,5,${Math.max(hurtA, 0.5)})` : 'rgba(0,0,0,.72)');
  c.fillStyle = vg; c.fillRect(0, 0, W, H);
  for (const s2 of S.splats) {
    const a = Math.min(1, s2.t / 1.2) * 0.45, x = s2.x * W, y = s2.y * H;
    c.fillStyle = `rgba(90,4,2,${a})`;
    let sd = s2.seed; const rnd = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
    c.beginPath(); c.arc(x, y, s2.r * 0.55, 0, TAU); c.fill();
    for (let i = 0; i < 9; i++) { const an = rnd() * TAU, dd = s2.r * (0.4 + rnd() * 0.7); c.beginPath(); c.arc(x + Math.cos(an) * dd, y + Math.sin(an) * dd + (1.2 - s2.t / 2.5) * 30 * rnd(), s2.r * (0.08 + rnd() * 0.16), 0, TAU); c.fill(); }
  }
  if (GRAIN && !POST.rt) { c.save(); c.globalAlpha = 0.07; c.translate(-(Math.random() * 128 | 0), -(Math.random() * 128 | 0)); c.fillStyle = GRAIN; c.fillRect(0, 0, W + 128, H + 128); c.restore(); }
  if (P.adrenT > 0) { const ag = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7); ag.addColorStop(0, 'rgba(255,224,106,0)'); ag.addColorStop(1, `rgba(255,224,106,${0.12 + Math.sin(S.time * 8) * 0.04})`); c.fillStyle = ag; c.fillRect(0, 0, W, H); }
  if (S.clouds.some(cl => hyp(P.x - cl.x, P.y - cl.y) < cl.r)) { c.fillStyle = 'rgba(120,140,30,.18)'; c.fillRect(0, 0, W, H); }
  const m = 22;
  // health
  const hx = m, hy = H - m - 64;
  c.fillStyle = 'rgba(8,9,12,.7)'; c.fillRect(hx - 10, hy - 12, 270, 80);
  c.font = `600 12px ${FUI}`; c.fillStyle = '#9a9486'; c.textAlign = 'left'; c.fillText(HERO.toUpperCase(), hx, hy + 2);
  const hpc = P.hp > P.maxHp * 0.6 ? '#5fd38d' : P.hp > 25 ? '#f2a03d' : '#e5533f';
  c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(hx, hy + 10, 200, 12);
  c.fillStyle = hpc; c.fillRect(hx, hy + 10, 200 * clamp(P.hp / P.maxHp, 0, 1), 12);
  c.font = `28px ${FDISP}`; c.fillStyle = hpc; c.fillText(Math.max(0, Math.ceil(P.hp)), hx + 208, hy + 26);
  c.font = `600 13px ${FUI}`;
  hudIcon('medkit', hx + 8, hy + 46); c.fillStyle = P.medkits ? '#e9e3d6' : '#5a5650'; c.fillText('× ' + P.medkits + '  Q', hx + 24, hy + 51);
  if (P.fuse) { c.fillStyle = '#ffd76f'; c.font = `600 12px ${FUI}`; c.fillText('FUSE IN HAND', hx + 110, hy + 2); c.font = `600 13px ${FUI}`; }
  hudIcon('adrenaline', hx + 98, hy + 46); c.fillStyle = P.adrenaline ? '#e9e3d6' : '#5a5650'; c.fillText('× ' + P.adrenaline + '  X', hx + 112, hy + 51);
  hudIcon('firebomb', hx + 180, hy + 46); c.fillStyle = P.firebombs ? '#e9e3d6' : '#5a5650'; c.fillText('× ' + P.firebombs + '  G', hx + 194, hy + 51);
  if (P.adrenT > 0) { c.fillStyle = '#ffe06a'; c.fillRect(hx, hy + 24, 200 * P.adrenT / 10, 3); }
  // coins
  if (S.coinFlash) S.coinFlash = Math.max(0, S.coinFlash - 1 / 60);
  c.textAlign = 'right'; c.fillStyle = 'rgba(8,9,12,.7)'; c.fillRect(W - m - 120, H - m - 140, 130, 32);
  c.font = `${20 + (S.coinFlash || 0) * 10}px ${FDISP}`; c.fillStyle = S.coinFlash ? '#fff2b0' : '#ffc83a'; c.fillText(P.coins, W - m, H - m - 116);
  hudIcon('coin', W - m - 104, H - m - 124); c.textAlign = 'left'; c.font = `600 13px ${FUI}`;
  // weapon
  const w = curW();
  c.textAlign = 'right';
  c.fillStyle = 'rgba(8,9,12,.7)'; c.fillRect(W - m - 250, H - m - 100, 260, 104);
  { // weapon slots: which number key picks what
    const slots = [['1', 'pistol', WEAPONS[P.side || 'pistol'].name], ['2', 'primary', P.primary ? WEAPONS[P.primary.type].name : 'empty'], ['3', 'melee', 'Katana']];
    c.font = `600 11px ${FUI}`; let sx = W - m;
    for (let i = slots.length - 1; i >= 0; i--) {
      const [key, id, nm] = slots[i], on = P.weapon === id, txt = nm.toUpperCase().replace('SERVICE ', '').replace('MACHINE PISTOL', 'SMG').replace('COMBAT SHOTGUN', 'AUTO SHOTGUN').replace('PUMP ', '').replace('HUNTING ', '').replace('FLARE LAUNCHER', 'LAUNCHER');
      const tw = c.measureText(txt).width;
      c.fillStyle = on ? '#f2a03d' : id === 'primary' && !P.primary ? '#4a4740' : '#8a8478'; c.fillText(txt, sx, H - m - 80);
      const kx = sx - tw - 22; c.fillStyle = on ? '#f2a03d' : 'rgba(233,227,214,.14)'; c.fillRect(kx, H - m - 92, 16, 16);
      c.fillStyle = on ? '#1a1206' : '#e9e3d6'; c.textAlign = 'center'; c.fillText(key, kx + 8, H - m - 80); c.textAlign = 'right';
      sx = kx - 12;
    }
  }
  c.font = `600 12px ${FUI}`; c.fillStyle = '#9a9486'; c.fillText(w.melee ? 'LEFT CLICK TO SLASH' : w.name.toUpperCase() + '   R RELOAD', W - m, H - m - 52);
  if (w.melee) { c.font = `44px ${FDISP}`; c.fillStyle = '#e9e3d6'; c.fillText('KATANA', W - m, H - m - 4); }
  else {
    c.font = `44px ${FDISP}`; const mag = curMag();
    c.fillStyle = mag === 0 ? '#e5533f' : '#e9e3d6';
    c.fillText(mag, W - m - 70, H - m - 4);
    c.font = `24px ${FDISP}`; c.fillStyle = '#9a9486'; c.fillText('/ ' + (P.weapon === 'primary' ? P.primary.reserve : '∞'), W - m, H - m - 6);
  }
  // flashlight state, next to the weapon box
  c.font = `600 11px ${FUI}`; c.fillStyle = P.lightOff ? '#8a8478' : '#ffe8a8'; c.fillText((P.lightOff ? 'LIGHT OFF' : 'LIGHT ON') + '  ·  F', W - m - 140, H - m - 120);
  drawKeyHints(c, m);
  // objective
  c.textAlign = 'left';
  const [obj, target] = objective();
  c.font = `600 15px ${FUI}`;
  const ow = Math.min(W - 2 * m - 200, Math.max(300, c.measureText(obj).width + 30));
  c.fillStyle = 'rgba(8,9,12,.6)'; c.fillRect(m - 10, m - 8, ow, 52);
  c.font = `600 11px ${FUI}`; c.fillStyle = '#f2a03d';
  c.fillText((S.C.finale ? 'FINALE' : 'CHAPTER ' + (S.ch + 1)) + ' · ' + S.C.name.toUpperCase() + ' · ' + D.label.toUpperCase(), m, m + 8);
  c.font = `600 15px ${FUI}`; c.fillStyle = '#e9e3d6'; c.fillText(obj, m, m + 30);
  // minimap (rotates with you)
  drawMinimap(target);
  // compass strip
  if (target) {
    const rel = angDiff(P.ang, Math.atan2(target.y - P.y, target.x - P.x)), dist = hyp(target.x - P.x, target.y - P.y);
    const cx = W / 2, cy = 34, half = Math.min(220, W * 0.2);
    c.fillStyle = 'rgba(8,9,12,.5)'; c.fillRect(cx - half, cy - 14, half * 2, 28);
    c.fillStyle = 'rgba(233,227,214,.35)'; for (let a = -4; a <= 4; a++) c.fillRect(cx + a * half / 4.5, cy + 6, 1, 6);
    const x = cx + clamp(rel / (Math.PI / 2), -1, 1) * (half - 12);
    c.fillStyle = '#f2a03d'; c.beginPath(); c.moveTo(x, cy + 8); c.lineTo(x - 7, cy - 4); c.lineTo(x + 7, cy - 4); c.closePath(); c.fill();
    c.font = `600 11px ${FUI}`; c.textAlign = 'center'; c.fillText(Math.round(dist * K) + ' m', x, cy + 26);
    if (Math.abs(rel) > Math.PI / 2) { c.fillText(rel < 0 ? '◀ BEHIND' : 'BEHIND ▶', rel < 0 ? cx - half + 40 : cx + half - 40, cy + 4); }
  }
  // boss bar
  if (S.boss && !S.boss.dead) {
    const bw = Math.min(420, W - 80), bx = W / 2 - bw / 2, by = 92;
    c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(bx - 4, by - 18, bw + 8, 32);
    c.font = `600 11px ${FUI}`; c.fillStyle = '#ff8a6a'; c.textAlign = 'center'; c.fillText(S.boss.boss ? S.boss.boss.name : 'JUGGERNAUT', W / 2, by - 4);
    c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(bx, by + 2, bw, 8);
    c.fillStyle = '#c2402f'; c.fillRect(bx, by + 2, bw * Math.max(0, S.boss.hp / S.boss.maxHp), 8);
  }
  // damage direction arcs
  for (const d of P.dmgDirs) {
    const rel = angDiff(P.ang, d.a) - Math.PI / 2;
    c.strokeStyle = `rgba(255,50,30,${d.t * 0.8})`; c.lineWidth = 8;
    c.beginPath(); c.arc(W / 2, H / 2, Math.min(W, H) * 0.22, rel - 0.32, rel + 0.32); c.stroke();
  }
  // banners
  c.textAlign = 'center';
  S.banners.forEach((b, i) => {
    const a = Math.min(1, b.t / 0.5, (b.dur - b.t) / 0.25 + 0.001);
    const y = H * 0.27 + i * 70;
    c.globalAlpha = clamp(a, 0, 1);
    c.font = `${b.sub === 'Finale' || b.sub.startsWith('Chapter') ? 64 : 40}px ${FDISP}`;
    c.fillStyle = 'rgba(0,0,0,.6)'; c.fillText(b.text, W / 2 + 2, y + 2);
    c.fillStyle = b.col; c.fillText(b.text, W / 2, y);
    if (b.sub) { c.font = `600 14px ${FUI}`; c.fillStyle = '#e9e3d6'; c.fillText(b.sub.toUpperCase(), W / 2, y + 26); }
    c.globalAlpha = 1;
  });
  if (S.subs.length && S.subs[0].text) {
    const sb = S.subs[0], a = clamp(Math.min(sb.t / 0.4, 1), 0, 1);
    c.globalAlpha = a; c.font = `600 16px ${FUI}`;
    const lines = wrapText(c, sb.text, Math.min(720, W - 80));
    const bh = 34 + lines.length * 22, by = H - 120 - bh;
    c.fillStyle = 'rgba(6,7,9,.78)'; c.fillRect(W / 2 - Math.min(760, W - 40) / 2, by, Math.min(760, W - 40), bh);
    c.textAlign = 'center'; c.font = `600 11px ${FUI}`; c.fillStyle = sb.who === VARGA ? '#f2a03d' : '#7dffb0'; c.fillText(sb.who, W / 2, by + 18);
    c.font = `600 16px ${FUI}`; c.fillStyle = '#e9e3d6'; lines.forEach((ln, i) => c.fillText(ln, W / 2, by + 40 + i * 22));
    c.globalAlpha = 1;
  }
  if (S.noteShow) {
    const ns = S.noteShow, a = clamp(Math.min(ns.t / 0.6, ((ns.keep ? 12 : 10) - ns.t) / 0.3), 0, 1);
    c.save(); c.globalAlpha = a; c.font = `17px "Special Elite", "Courier New", monospace`;
    const nw = Math.min(380, W * 0.34), lines = [].concat(...ns.text.split('\n').map(pp => pp ? wrapText(c, pp, nw - 40) : ['']));
    const nh = 40 + lines.length * 24, nx = 26, ny = H / 2 - nh / 2;
    c.translate(nx + nw / 2, ny + nh / 2); c.rotate(-0.02); c.translate(-(nx + nw / 2), -(ny + nh / 2));
    c.fillStyle = ns.keep ? '#f6e4e4' : '#e9e0c8'; c.fillRect(nx, ny, nw, nh); c.fillStyle = ns.keep ? 'rgba(200,60,100,.35)' : 'rgba(120,90,40,.15)'; c.fillRect(nx, ny, nw, 6);
    c.fillStyle = ns.keep ? '#5a1f33' : '#2a2a40'; c.textAlign = 'left'; lines.forEach((ln, i) => c.fillText(ln, nx + 20, ny + 32 + i * 24));
    c.restore();
  }
  drawTips(c);
  if (S.prompt && !P.pinnedBy) {
    c.font = `600 15px ${FUI}`; const tw = c.measureText(S.prompt).width + 28;
    c.fillStyle = 'rgba(8,9,12,.8)'; c.fillRect(W / 2 - tw / 2, H * 0.62, tw, 34);
    c.fillStyle = '#f2a03d'; c.fillText(S.prompt, W / 2, H * 0.62 + 22);
  }
  if (P.pinnedBy) {
    c.font = `56px ${FDISP}`; c.fillStyle = '#ff6a4a'; c.fillText('MASH SPACE', W / 2, H * 0.62);
    const bw = 260; c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(W / 2 - bw / 2, H * 0.62 + 16, bw, 10);
    c.fillStyle = '#f2a03d'; c.fillRect(W / 2 - bw / 2, H * 0.62 + 16, bw * P.mash / D.mash, 10);
  }
  // crosshair
  if (!P.pinnedBy && P.healT <= 0) {
    const cx = W / 2, cy = H / 2, gap = 5 + (P.moving ? 4 : 0) + (P.sprint ? 8 : 0) + P.kick * 8 + w.spread * 60;
    c.strokeStyle = 'rgba(233,227,214,.9)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(cx - gap - 8, cy); c.lineTo(cx - gap, cy); c.moveTo(cx + gap, cy); c.lineTo(cx + gap + 8, cy); c.moveTo(cx, cy - gap - 8); c.lineTo(cx, cy - gap); c.moveTo(cx, cy + gap); c.lineTo(cx, cy + gap + 8); c.stroke();
    c.fillStyle = 'rgba(233,227,214,.9)'; c.fillRect(cx - 1, cy - 1, 2, 2);
    if (S.hitMark) {
      const hm = S.hitMark; c.strokeStyle = hm.kill ? (hm.head ? '#ff4a3a' : '#ff8a6a') : 'rgba(255,255,255,.95)'; c.lineWidth = hm.head ? 3 : 2;
      const a = 7, b = 14; c.beginPath(); c.moveTo(cx - a, cy - a); c.lineTo(cx - b, cy - b); c.moveTo(cx + a, cy - a); c.lineTo(cx + b, cy - b); c.moveTo(cx - a, cy + a); c.lineTo(cx - b, cy + b); c.moveTo(cx + a, cy + a); c.lineTo(cx + b, cy + b); c.stroke();
    }
  }
  const ring = P.reloadT > 0 ? 1 - P.reloadT / w.reload : P.healT > 0 ? 1 - P.healT / 2.6 : 0;
  if (ring > 0) {
    c.strokeStyle = P.healT > 0 ? '#5fd38d' : '#f2a03d'; c.lineWidth = 3; c.beginPath(); c.arc(W / 2, H / 2, 24, -Math.PI / 2, -Math.PI / 2 + ring * TAU); c.stroke();
    c.font = `600 11px ${FUI}`; c.fillStyle = c.strokeStyle; c.fillText(P.healT > 0 ? 'HEALING' : 'RELOADING', W / 2, H / 2 + 44);
  } else if (curMag() === 0 && P.weapon === 'primary' && P.primary.reserve === 0) { c.font = `600 11px ${FUI}`; c.fillStyle = '#e5533f'; c.fillText('OUT OF AMMO', W / 2, H / 2 + 44); }
  if (!document.pointerLockElement && mode === 'play' && S.time > 0.5) { c.font = `600 12px ${FUI}`; c.fillStyle = 'rgba(233,227,214,.7)'; c.fillText('Click to capture the mouse', W / 2, H - 24); }
}
function drawMinimap(target) {
  const P = S.P, c = hctx, R = Math.min(78, W * 0.09), cx = W - 22 - R, cy = 22 + R, s = 4;
  c.save();
  c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fillStyle = 'rgba(6,7,9,.78)'; c.fill(); c.clip();
  c.translate(cx, cy); c.rotate(-P.ang - Math.PI / 2);
  c.drawImage(R3.mini, -P.x * K * s, -P.y * K * s);
  c.fillStyle = '#ff6a4a';
  for (const z of S.Z) if (!isCommon(z) && z.see && hyp(z.x - P.x, z.y - P.y) < 700) { c.beginPath(); c.arc((z.x - P.x) * K * s, (z.y - P.y) * K * s, 3, 0, TAU); c.fill(); }
  c.restore();
  if (target) {
    const a = Math.atan2(target.y - P.y, target.x - P.x) - P.ang - Math.PI / 2, d = Math.min(R - 7, hyp(target.x - P.x, target.y - P.y) * K * s);
    c.fillStyle = '#f2a03d'; c.beginPath(); c.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 5, 0, TAU); c.fill();
  }
  c.fillStyle = '#e9e3d6'; c.beginPath(); c.moveTo(cx, cy - 7); c.lineTo(cx - 5, cy + 5); c.lineTo(cx + 5, cy + 5); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(233,227,214,.25)'; c.lineWidth = 1; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
}
function wrapText(c, text, maxW) { const out = []; let line = ''; for (const w2 of text.split(' ')) { const tl = line ? line + ' ' + w2 : w2; if (c.measureText(tl).width > maxW && line) { out.push(line); line = w2; } else line = tl; } if (line) out.push(line); return out; }
function hudIcon(type, x, y) {
  const c = hctx; c.save(); c.translate(x, y);
  if (type === 'coin') { c.fillStyle = '#ffc83a'; c.beginPath(); c.arc(0, 0, 7, 0, TAU); c.fill(); c.fillStyle = '#8a6a10'; c.fillRect(-1.5, -4, 3, 8); }
  else if (type === 'adrenaline') { c.fillStyle = '#ffe06a'; c.fillRect(-8, -2.5, 12, 5); c.fillStyle = '#aaa'; c.fillRect(4, -0.75, 6, 1.5); c.fillStyle = '#666'; c.fillRect(-11, -4, 3, 8); }
  else if (type === 'medkit') { c.fillStyle = '#e9e3d6'; c.fillRect(-8, -6, 16, 12); c.fillStyle = '#c2402f'; c.fillRect(-2, -4, 4, 8); c.fillRect(-5, -2, 10, 4); }
  else { c.fillStyle = '#6a8a3a'; c.beginPath(); c.arc(0, 2, 6, 0, TAU); c.fill(); c.fillRect(-1.5, -8, 3, 6); c.fillStyle = '#ffb03a'; c.beginPath(); c.arc(0, -9, 2.5, 0, TAU); c.fill(); }
  c.restore();
}
function objective() {
  const L = S.L, ev = S.ev;
  if (S.C.finale) {
    if (ev.state === 'reach') return ['Light the lighthouse beacon', L.beacon];
    if (ev.state === 'defend') return ['Hold out until the Morning Star arrives  ' + fmt(ev.t), null];
    if (ev.state === 'arrive') return ['Kill THE ALPHA. It is blocking the pier!', null];
    return ['Get to the end of the pier!', L.exit];
  }
  if (ev.state === 'hold') return ['Hold out until the gate opens  ' + fmt(ev.t), null];
  const e = curEvent();
  if (e) {
    if (e.kind === 'fuse') { if (e.state === 'active') return ['The shutter is opening...', null]; const f = L.pickups.find(p => p.type === 'fuse'); return S.P.fuse ? ['Fit the fuse in the shutter panel', e.panel] : ['Find a fuse to power the shutter', f || null]; }
    if (e.kind === 'hold') return e.state === 'active' ? ['Hold out while the shutter opens  ' + fmt(e.t), null] : ['Start the shutter motor', e.panel];
    if (e.kind === 'nest') return ['Destroy the nest blocking the way', e.nest && !e.nest.dead ? e.nest : null];
    if (e.kind === 'trap') return ['Survive until the doors unlock  ' + fmt(e.t), null];
  }
  if (ev.state === 'pre') return ['Start the generator to open the fairground gate', L.lever];
  if (S.bossState === 'active') return ['Kill ' + (S.boss && S.boss.boss ? S.boss.boss.name : 'the boss') + ' to unlock the safe house', null];
  return ['Reach the safe house', L.exit];
}

// ---------------------------------------------------------------- loop
let last = performance.now();
function frame(now) {
  const raw = now - last, dt = Math.min(0.05, raw / 1000); last = now;
  if (mode === 'play' && raw < 250) adaptRes(raw);
  if (S && mode === 'play' && !window.__llhHold) update(dt);
  if (S && R3.scene && (mode === 'play' || mode === 'paused' || mode === 'reading' || mode === 'dead' || mode === 'complete' || mode === 'ending')) render();
  for (const k in pressed) delete pressed[k];
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- screens
const screens = ['s-dedication', 's-menu', 's-chapter', 's-pause', 's-dead', 's-complete', 's-ending', 's-keypad', 's-letter'];
function show(id) {
  screens.forEach(s => { $('#' + s).hidden = s !== id; });
  const deco = id === 's-menu' || id === 's-dedication';
  $('#skyline').style.display = deco ? '' : 'none'; $('#beam').style.display = deco ? '' : 'none';
  document.body.classList.toggle('playing', !id);
  if (id) { const b = $('#' + id + ' button.primary:not([hidden])'); if (b) setTimeout(() => b.focus({ preventScroll: true }), 30); }
}
function clearView() { renderer.clear(); hctx.setTransform(1, 0, 0, 1, 0, 0); hctx.clearRect(0, 0, hud.width, hud.height); }
function fillDedication(prefix) {
  const to = String(G.to || '').trim(), from = String(G.from || '').trim();
  $('#' + prefix + '-for').textContent = to ? 'For ' + to : 'For you';
  $('#' + prefix + '-msg').textContent = String(G.message || '').trim() || 'I made this little world just for you.';
  $('#' + prefix + '-sig').textContent = from ? '— ' + from : '';
}
function updateMuteLabel() { $('#b-mute').textContent = 'Sound: ' + (SFX.muted ? 'off' : 'on'); }
function pause() { if (mode !== 'play') return; $('#p-keys').innerHTML = KEY_HINTS.slice(0, -1).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join(''); mode = 'paused'; mouse.down = false; releasePointer(); $('#p-title').textContent = pick(['Catch your breath', 'Reload. Breathe.', 'The dead can wait']); updateMuteLabel(); show('s-pause'); }
function resume() { if (mode !== 'paused') return; mode = 'play'; show(null); last = performance.now(); lockPointer(); }
// ---- the gift layer: keypad, letter and keepsakes page
let letterFromGame = false;
function closeReading() {
  if (mode !== 'reading') return;
  for (const k in keys) keys[k] = false; for (const k in pressed) delete pressed[k];
  if (S && letterFromGame) { mode = 'play'; show(null); last = performance.now(); lockPointer(); }
  else { mode = 'menu'; show('s-menu'); }
}
function openKeypad() {
  mode = 'reading'; mouse.down = false; releasePointer(); letterFromGame = true;
  $('#kp-hint').textContent = String(G.secretHint || '').trim() || 'Four digits.';
  $('#kp-in').value = ''; $('#kp-msg').textContent = '';
  show('s-keypad'); setTimeout(() => $('#kp-in').focus(), 40);
}
function tryCode() {
  if (mode !== 'reading' || !S || !S.L.secret || S.L.secret.open) return;
  const v = $('#kp-in').value.replace(/\D/g, '');
  if (CODES.includes(v)) {
    const L = S.L; L.secret.open = true; L.secret.door.forEach(i => L.grid[i] = 0);
    R3.secretDoor.forEach(g => R3.scene.remove(g)); R3.secretDoor = [];
    computeFlow(); buildMinimap(); SFX.door(); SFX.tone(523, 0.6, 'sine', 0.08); SFX.tone(659, 0.6, 'sine', 0.07, 0, 0.15); SFX.tone(784, 0.9, 'sine', 0.07, 0, 0.3);
    closeReading(); banner('THE DOOR CLICKS OPEN', 'Someone left a light on for you', 3, '#ffb070');
  } else { SFX.dry(); $('#kp-msg').textContent = pick(['Nope. Think about it' + (TO ? ', ' + TO : '') + '.', 'The light stays red. Try again.', 'Not that one. You know this.']); $('#kp-in').select(); }
}
function openLetter(fromGame) {
  letterFromGame = fromGame; mode = 'reading'; mouse.down = false; releasePointer();
  $('#l-for').textContent = TO ? 'For ' + TO : 'For you';
  $('#l-text').textContent = LETTER; $('#b-letter-close').textContent = fromGame ? 'Back to the docks' : 'Back';
  show('s-letter'); $('#s-letter').scrollTop = 0;
}
function renderKeeps() {
  const got = store.get('keeps', []), ch = i => { for (let c = 0; c < 4; c++) if (keepsFor(c).includes(i)) return c; return 0; };
  const items = KEEPS.map((t, i) => got.includes(i)
    ? `<div class="keep"><span class="label">Keepsake ${i + 1}</span><p class="story"></p></div>`
    : `<div class="keep locked"><span class="label">Keepsake ${i + 1}</span><p class="hint">Still hidden in ${CHAPTERS[ch(i)].name}${ch(i) < 3 ? ', in a side room' : ''}.</p></div>`);
  $('#keeps').innerHTML = `<p class="hint">${got.length} of ${KEEPS.length} found</p>` + items.join('');
  [...$('#keeps').querySelectorAll('.keep:not(.locked) .story')].forEach((el, j) => { el.textContent = KEEPS[got.slice().sort((a, b) => a - b)[j]]; });
  const lb = $('#b-reread'); lb.hidden = !LETTER; lb.disabled = !store.get('letter', false);
  lb.textContent = store.get('letter', false) ? 'Read the letter again' : 'A locked letter · somewhere on the docks';
}
let pendingChapter = null;
function chapterCard(chi, loadout, mid) {
  pendingChapter = { chi, loadout, mid };
  const C = CHAPTERS[chi];
  $('#c-kicker').textContent = (C.finale ? 'Finale' : 'Chapter ' + (chi + 1)) + ' · ' + (mid ? 'Continuing from your checkpoint' : C.sub);
  $('#c-title').textContent = C.name;
  $('#c-story').textContent = C.intro;
  S = null; mode = 'card'; releasePointer();
  clearView();
  show('s-chapter');
}
function begin() {
  SFX.init();
  const { chi, loadout, mid } = pendingChapter;
  startChapter(chi, mid ? mid.lo : loadout, mid, loadout);
  mode = 'play'; show(null); last = performance.now(); lastRender = performance.now();
  lockPointer();
}
function toMenu() {
  S = null; mode = 'menu'; releasePointer();
  clearView();
  refreshMenu(); show('s-menu');
}
function refreshMenu() {
  const save = store.get('save', null);
  const cont = $('#b-continue');
  if (save && (save.ch > 0 || save.mid) && save.ch < CHAPTERS.length) { cont.hidden = false; cont.textContent = 'Continue · ' + CHAPTERS[save.ch].name + (save.mid ? ' (checkpoint)' : ''); $('#b-new').classList.remove('primary'); }
  else { cont.hidden = true; $('#b-new').classList.add('primary'); }
  document.querySelectorAll('#diffs button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.diff === diffKey)));
  $('#diff-hint').textContent = D.hint;
  const prog = store.get('progress', 0);
  $('#chlist').innerHTML = CHAPTERS.map((c, i) => `<button data-ch="${i}" ${i > prog ? 'disabled' : ''}><span>${c.finale ? 'Finale' : 'Chapter ' + (i + 1)} · ${c.name}</span><small>${i > prog ? 'Locked' : c.sub}</small></button>`).join('');
  document.querySelectorAll('#chlist button').forEach(b => b.onclick = () => chapterCard(+b.dataset.ch, freshLoadout(+b.dataset.ch)));
}
function syncSens() { document.querySelectorAll('.sens').forEach(i => { i.value = sens; }); document.querySelectorAll('.sens-val').forEach(s => s.textContent = sens); }
document.querySelectorAll('.sens').forEach(i => i.addEventListener('input', () => { sens = clamp(+i.value, 1, 10); store.set('sens', sens); syncSens(); }));
syncSens();
$('#b-dedi-go').onclick = () => { SFX.init(); toMenu(); };
document.querySelectorAll('[data-gfx]').forEach(b => { b.setAttribute('aria-pressed', String((b.dataset.gfx === 'high') === GFX_HIGH)); b.onclick = () => { if ((b.dataset.gfx === 'high') === GFX_HIGH) return; store.set('gfx', b.dataset.gfx); location.reload(); }; });
$('#b-new').onclick = () => { SFX.init(); store.set('save', null); chapterCard(0, freshLoadout(0)); };
$('#b-continue').onclick = () => { SFX.init(); const s = store.get('save', null); if (s) chapterCard(s.ch, s.loadout, s.mid); };
$('#b-chapters').onclick = () => { $('#p-chapters').hidden = !$('#p-chapters').hidden; $('#p-controls').hidden = true; $('#p-keeps').hidden = true; };
$('#b-controls').onclick = () => { $('#p-controls').hidden = !$('#p-controls').hidden; $('#p-chapters').hidden = true; $('#p-keeps').hidden = true; };
$('#b-keeps').hidden = !KEEPS.length && !LETTER;
$('#b-keeps').onclick = () => { renderKeeps(); $('#p-keeps').hidden = !$('#p-keeps').hidden; $('#p-chapters').hidden = true; $('#p-controls').hidden = true; };
$('#b-reread').onclick = () => openLetter(false);
$('#b-kp-go').onclick = tryCode;
$('#b-kp-back').onclick = closeReading;
$('#b-letter-close').onclick = closeReading;
$('#b-dedication').onclick = () => { fillDedication('d'); show('s-dedication'); };
document.querySelectorAll('#diffs button').forEach(b => b.onclick = () => { diffKey = b.dataset.diff; D = DIFFS[diffKey]; store.set('diff', diffKey); refreshMenu(); });
$('#b-begin').onclick = begin;
$('#b-resume').onclick = resume;
$('#b-mute').onclick = () => { SFX.setMuted(!SFX.muted); updateMuteLabel(); };
$('#b-restart').onclick = () => chapterCard(S.ch, lastLoadout);
$('#b-quit').onclick = () => { saveProgress(); toMenu(); };
$('#b-retry').onclick = () => chapterCard(S.ch, lastLoadout);
$('#b-revive').onclick = revive;
$('#b-dead-menu').onclick = () => { saveProgress(); toMenu(); };
$('#b-next').onclick = () => { const n = S.ch + 1, lo = S.nextLoadout; chapterCard(n, lo); };
$('#b-cp-menu').onclick = toMenu;
$('#b-end-menu').onclick = toMenu;

// boot
fillDedication('d');
show('s-dedication');

// test hook (harmless in production)
window.__llh = { get S() { return S; }, get mode() { return mode; }, startChapter: (c, lo) => { pendingChapter = { chi: c, loadout: lo || freshLoadout(c) }; begin(); }, CHAPTERS, freshLoadout, spawnZombie, damageZombie, genLevel, VM, victory,
  objective: () => objective(), die: () => die(), renderer, R3, render: () => render(), keys, pressed, mouse, tick: (dt, n) => { for (let i = 0; i < n && S && mode === 'play'; i++) { update(dt); for (const k in pressed) delete pressed[k]; } return mode; } };
})();
