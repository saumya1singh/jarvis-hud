import '@fontsource/orbitron/400.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/share-tech-mono/400.css';
import './style.css';

import { HoloScene, HOLOGRAMS } from './scene.js';
import { HandTracker, startCamera } from './tracker.js';
import { GestureEngine } from './gestures.js';
import { Sfx } from './audio.js';
import { FX, heartPoints, sampleGlyph } from './effects.js';

const $ = (id) => document.getElementById(id);
const sfx = new Sfx();
const scene = new HoloScene($('scene'));
const engine = new GestureEngine();
const fx = new FX(document.getElementById('fx'));
let drawMode = false;
const video = $('webcam');
let tracker = null;
let mode = 'booting'; // 'camera' | 'sim' | 'booting'

// ---------------------------------------------------------------- logging
const logEl = $('log'), bootLog = $('bootLog');
function log(msg, cls = '') {
  const ts = new Date().toTimeString().slice(0, 8);
  const line = document.createElement('div'); line.className = cls; line.textContent = `[${ts}] ${msg}`;
  logEl.appendChild(line); while (logEl.children.length > 8) logEl.firstChild.remove();
  const b = document.createElement('div'); b.className = cls; b.textContent = `> ${msg}`;
  bootLog.appendChild(b); while (bootLog.children.length > 6) bootLog.firstChild.remove();
  console.log('[JARVIS]', msg);
}
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  $('toasts').appendChild(t); setTimeout(() => t.remove(), 2300);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
}

// ---------------------------------------------------------------- hologram buttons
const holoBtns = HOLOGRAMS.map((h, i) => {
  const b = document.createElement('button'); b.className = 'hud-btn holo'; b.dataset.holo = i;
  b.innerHTML = `<span>${h.name}</span><em>0${i + 1}</em>`; $('holoButtons').appendChild(b); return b;
});
function selectHologram(i) {
  const idx = scene.setHologram(i);
  holoBtns.forEach((b, j) => b.classList.toggle('on', j === idx));
  const n = $('holoName'); n.textContent = HOLOGRAMS[idx].name; $('holoDesc').textContent = HOLOGRAMS[idx].desc;
  n.classList.remove('flash'); void n.offsetWidth; n.classList.add('flash');
  sfx.swap(); log(`Hologram loaded: ${HOLOGRAMS[idx].name}`);
}
holoBtns[0].classList.add('on');

const actions = {
  reset: () => { scene.reset(); toast('VIEW RESET'); log('View matrix reset'); },
  burst: () => { scene.burst(1.4); toast('PARTICLE BURST'); log('Particle burst discharged'); },
  spin: (b) => { scene.autoSpin = !scene.autoSpin; b.classList.toggle('on', scene.autoSpin); toast(`AUTO-SPIN ${scene.autoSpin ? 'ON' : 'OFF'}`); },
  camera: (b) => { const off = $('pip').classList.toggle('off'); b.classList.toggle('on', !off); },
  draw: (b) => { drawMode = !drawMode; b.classList.toggle('on', drawMode); toast(drawMode ? 'AIR DRAW ON · POINT TO DRAW' : 'AIR DRAW OFF'); log(drawMode ? 'Air Draw engaged: point to draw, hold open palm to erase' : 'Air Draw disengaged'); },
  clear: () => { fx.clearDrawing(); toast('INK CLEARED'); },
  sound: (b) => { sfx.enabled = !sfx.enabled; b.classList.toggle('on', sfx.enabled); if (sfx.enabled) sfx.ensure(); toast(`AUDIO ${sfx.enabled ? 'ONLINE' : 'MUTED'}`); },
};
document.querySelectorAll('.hud-btn[data-action]').forEach((b) => { if (['spin', 'camera', 'sound'].includes(b.dataset.action)) b.classList.add('on'); });

function pressButton(b) {
  b.classList.remove('pressed'); void b.offsetWidth; b.classList.add('pressed');
  sfx.click();
  if (b.dataset.holo !== undefined) selectHologram(+b.dataset.holo);
  else if (b.dataset.action) actions[b.dataset.action]?.(b);
}
// Mouse clicks still work as a convenience.
document.querySelectorAll('#hud .hud-btn').forEach((b) => b.addEventListener('click', () => { sfx.ensure(); pressButton(b); }));
const allButtons = () => [...document.querySelectorAll('#hud .hud-btn')];
function buttonAt(x, y) {
  for (const b of allButtons()) {
    const r = b.getBoundingClientRect(), pad = 10;
    if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return b;
  }
  return null;
}

// ---------------------------------------------------------------- celebrations
let lastCelebration = 0, thumbShape = null;
function celebrate(kind, at) {
  const now = performance.now(); if (now - lastCelebration < 2600) return; lastCelebration = now;
  const el = $('celebrate');
  const cfg = kind === 'heart'
    ? { glyph: '💖', text: 'LOVE DETECTED', sub: 'EMOTIONAL CORE · 100%', glow: '#ff4f9a' }
    : { glyph: '👍', text: 'AWESOME!', sub: 'APPROVAL REGISTERED', glow: '#ffb43c' };
  $('celGlyph').textContent = cfg.glyph; $('celText').textContent = cfg.text; $('celSub').textContent = cfg.sub;
  el.style.setProperty('--glow', cfg.glow); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  if (kind === 'heart') { fx.hearts(at?.x, at?.y); scene.morphTo(heartPoints(4000), 4.5); sfx.love(); }
  else {
    fx.confetti(at?.x, at?.y);
    thumbShape = thumbShape || sampleGlyph('👍', { fallback: 'LIKE' });
    scene.morphTo(thumbShape.map((p) => ({ ...p, r: Math.min(1, p.r * 1.1 + 0.1), g: Math.min(1, p.g * 0.95 + 0.05), b: p.b * 0.6 })), 4);
    sfx.triumph();
  }
  log(kind === 'heart' ? '❤ Hand-heart detected — love burst deployed' : '👍 Thumbs up detected — celebration deployed');
}

// Two-hand heart: index tips touching on top, thumb tips touching below.
function detectHeart(hands) {
  if (hands.length < 2 || !hands[0].landmarks || !hands[1].landmarks) return null;
  const [A, B] = [hands[0].landmarks, hands[1].landmarks];
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const palm = (dist(A[0], A[9]) + dist(B[0], B[9])) / 2;
  const idx = dist(A[8], B[8]), th = dist(A[4], B[4]);
  const idxY = (A[8].y + B[8].y) / 2, thY = (A[4].y + B[4].y) / 2;
  if (idx < palm * 0.65 && th < palm * 0.65 && thY - idxY > palm * 0.45) {
    const cx = (hands[0].cursor.x + hands[1].cursor.x) / 2;
    const cy = ((idxY + thY) / 2) * innerHeight;
    return { x: cx, y: cy };
  }
  return null;
}

// ---------------------------------------------------------------- reticles
const reticles = new Map();
function reticleFor(id) {
  if (reticles.has(id)) return reticles.get(id);
  const el = document.createElement('div'); el.className = 'reticle';
  el.innerHTML = `<svg viewBox="0 0 64 64">
    <circle cx="32" cy="32" r="28" fill="none" stroke="#00e5ff" stroke-width="1" opacity=".35"/>
    <g class="spin"><path d="M32 2 A30 30 0 0 1 62 32" fill="none" stroke="#00e5ff" stroke-width="2.5"/><path d="M32 62 A30 30 0 0 1 2 32" fill="none" stroke="#00e5ff" stroke-width="2.5"/></g>
    <g class="spin2"><circle cx="32" cy="32" r="18" fill="none" stroke="#00e5ff" stroke-width="1.5" stroke-dasharray="4 6"/></g>
    <circle class="dwell" cx="32" cy="32" r="24" fill="none" stroke="#ffb43c" stroke-width="4" stroke-dasharray="150.8" stroke-dashoffset="150.8"/>
    <circle cx="32" cy="32" r="3" fill="#e8fbff"/>
  </svg><div class="tag"></div>`;
  $('reticles').appendChild(el);
  const r = { el, tag: el.querySelector('.tag'), dwell: el.querySelector('.dwell'), last: 0 };
  reticles.set(id, r); return r;
}

// ---------------------------------------------------------------- interaction controller
const GESTURE_LABEL = { heart: 'HEART ♥', thumbsup: 'THUMBS UP', pinch: 'GRAB', open: 'REPULSOR', fist: 'GRAVITY WELL', point: 'POINTER', peace: 'SWITCH', none: 'TRACKING' };
const ctl = { heartSince: 0, thumbFired: new Set(), zoom: null, grab: new Map(), dwell: new Map(), peaceFired: new Set(), hover: new Set(), activeG: new Set() };

function interact(hands, dt) {
  scene.forces = [];
  ctl.activeG.clear();
  const hoveredNow = new Set();
  // ---- hand heart (overrides per-hand gestures)
  const heart = detectHeart(hands);
  if (heart) {
    hands.forEach((h) => (h.gesture = 'heart'));
    ctl.activeG.add('heart');
    if (!ctl.heartSince) ctl.heartSince = performance.now();
    if (performance.now() - ctl.heartSince > 350) {
      if (!ctl.heartFired) { ctl.heartFired = true; lastCelebration = 0; celebrate('heart', heart); }
      scene.extendMorph(1.2);
    }
  } else { ctl.heartSince = 0; ctl.heartFired = false; }
  const pinching = hands.filter((h) => h.gesture === 'pinch');

  // ---- two-hand pinch: zoom + roll
  if (pinching.length >= 2) {
    const [a, b] = pinching, dx = b.pinchPoint.x - a.pinchPoint.x, dy = b.pinchPoint.y - a.pinchPoint.y;
    const dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    if (!ctl.zoom) { ctl.zoom = { dist, ang, scale: scene.targetScale, roll: scene.roll }; sfx.grab(); log('Bimanual zoom engaged'); }
    scene.targetScale = Math.min(3.2, Math.max(0.35, ctl.zoom.scale * (dist / Math.max(ctl.zoom.dist, 1))));
    let dA = ang - ctl.zoom.ang; if (dA > Math.PI) dA -= 2 * Math.PI; if (dA < -Math.PI) dA += 2 * Math.PI;
    scene.roll = ctl.zoom.roll - dA;
    ctl.activeG.add('zoom');
  } else if (ctl.zoom) { ctl.zoom = null; sfx.release(); }

  for (const h of hands) {
    const r = reticleFor(h.id); r.last = performance.now();
    const pt = h.gesture === 'pinch' ? h.pinchPoint : h.gesture === 'open' || h.gesture === 'fist' ? h.palm : h.cursor;
    r.el.style.transform = `translate(${pt.x}px, ${pt.y}px)`;
    r.el.className = `reticle ${h.gesture}`; r.el.style.opacity = 1;
    r.tag.textContent = `H${h.id} · ${GESTURE_LABEL[h.gesture] || ''}`;
    let dwellP = 0;

    if (h.gesture === 'pinch' && pinching.length === 1) {
      let g = ctl.grab.get(h.id);
      if (!g) {
        const btn = buttonAt(h.pinchPoint.x, h.pinchPoint.y);
        g = { last: { ...h.pinchPoint }, consumed: !!btn };
        if (btn) pressButton(btn); else { sfx.grab(); }
        ctl.grab.set(h.id, g);
      }
      if (!g.consumed) {
        const dx = h.pinchPoint.x - g.last.x, dy = h.pinchPoint.y - g.last.y;
        scene.rotVel.y = scene.rotVel.y * 0.5 + (dx * 0.009 / dt) * 0.5;
        scene.rotVel.x = scene.rotVel.x * 0.5 + (dy * 0.009 / dt) * 0.5;
        ctl.activeG.add('pinch');
      }
      g.last = { ...h.pinchPoint };
    } else if (h.gesture !== 'pinch' && ctl.grab.has(h.id)) {
      if (!ctl.grab.get(h.id).consumed) sfx.release();
      ctl.grab.delete(h.id);
    }

    if (h.gesture === 'open') {
      scene.forces.push({ pos: scene.screenToWorld(h.palm.x, h.palm.y), strength: 1 });
      ctl.activeG.add('open');
    } else if (h.gesture === 'fist') {
      scene.forces.push({ pos: scene.screenToWorld(h.palm.x, h.palm.y), strength: -1 });
      ctl.activeG.add('fist');
    }

    // Point + dwell to press buttons
    if (h.gesture === 'point') {
      ctl.activeG.add('point');
      const btn = buttonAt(h.cursor.x, h.cursor.y);
      let dw = ctl.dwell.get(h.id);
      if (btn) {
        hoveredNow.add(btn);
        if (!dw || dw.btn !== btn) { dw = { btn, t: 0, fired: false }; ctl.dwell.set(h.id, dw); sfx.hover(); }
        dw.t += dt; dwellP = Math.min(1, dw.t / 0.85);
        btn.style.setProperty('--dwell', dwellP);
        if (dwellP >= 1 && !dw.fired) { dw.fired = true; pressButton(btn); }
      } else ctl.dwell.delete(h.id);
    } else {
      ctl.dwell.delete(h.id);
      const btn = buttonAt(pt.x, pt.y); if (btn) hoveredNow.add(btn);
    }

    // Thumbs up: celebration (once per hold)
    if (h.gesture === 'thumbsup') {
      ctl.activeG.add('thumbsup');
      dwellP = Math.min(1, h.held / 0.35);
      if (h.held > 0.35 && !ctl.thumbFired.has(h.id)) { ctl.thumbFired.add(h.id); lastCelebration = 0; celebrate('thumbsup', h.palm); }
      if (h.held > 0.35) scene.extendMorph(0.8);
    } else ctl.thumbFired.delete(h.id);

    // Air Draw: index finger paints light; holding an open palm wipes the canvas.
    if (drawMode) {
      const overUI = !!buttonAt(h.cursor.x, h.cursor.y) || [...document.querySelectorAll('.panel, .pip')].some((el) => { const r = el.getBoundingClientRect(); return h.cursor.x > r.left && h.cursor.x < r.right && h.cursor.y > r.top && h.cursor.y < r.bottom; });
      if (h.gesture === 'point' && !overUI) { fx.drawPoint(h.cursor); ctl.activeG.add('draw'); r.el.classList.add('draw'); r.tag.textContent = `H${h.id} · DRAWING`; }
      else if (h.id === ctl.drawHand || hands.length === 1) fx.endStroke();
      if (h.gesture === 'point') ctl.drawHand = h.id;
      if (h.gesture === 'open' && h.held > 1.0 && fx.strokes.length && !fx.clearing) { fx.clearDrawing(); toast('INK CLEARED'); }
    }

    // Peace sign: next hologram (once per hold)
    if (h.gesture === 'peace') {
      ctl.activeG.add('peace');
      dwellP = Math.min(1, h.held / 0.6);
      if (h.held > 0.6 && !ctl.peaceFired.has(h.id)) { ctl.peaceFired.add(h.id); selectHologram(scene.current + 1); toast('HOLOGRAM SWITCH'); }
    } else ctl.peaceFired.delete(h.id);

    if (h.changed && h.gesture !== 'none') log(`H${h.id} gesture → ${GESTURE_LABEL[h.gesture]}`);
    r.dwell.style.strokeDashoffset = 150.8 * (1 - dwellP);
  }

  // Button hover visuals
  allButtons().forEach((b) => {
    const on = hoveredNow.has(b); b.classList.toggle('hover', on);
    if (!on || ![...ctl.dwell.values()].some((d) => d.btn === b)) b.style.setProperty('--dwell', 0);
  });
  // Fade reticles of lost hands
  for (const [id, r] of reticles) {
    if (performance.now() - r.last > 150) { r.el.style.opacity = 0; if (performance.now() - r.last > 3000) { r.el.remove(); reticles.delete(id); } }
  }
  for (const id of [...ctl.grab.keys()]) if (!hands.some((h) => h.id === id)) ctl.grab.delete(id);

  document.querySelectorAll('#gestureList li').forEach((li) => li.classList.toggle('active', ctl.activeG.has(li.dataset.g)));
  const names = { heart: 'HAND HEART', thumbsup: 'THUMBS UP', draw: 'AIR DRAW', zoom: 'ZOOM / ROLL', pinch: 'ROTATE', open: 'REPULSOR', fist: 'GRAVITY WELL', point: 'POINTER', peace: 'SWITCH' };
  $('teleGesture').textContent = ctl.activeG.size ? [...ctl.activeG].map((g) => names[g]).slice(0, 2).join(' + ') : hands.length ? 'TRACKING' : 'STANDBY';
}

// ---------------------------------------------------------------- camera PIP with skeleton
const pip = $('pipCanvas').getContext('2d');
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function drawPip(hands) {
  const W = 320, H = 240;
  pip.fillStyle = '#000'; pip.fillRect(0, 0, W, H);
  if (mode === 'camera' && video.readyState >= 2) {
    pip.save(); pip.translate(W, 0); pip.scale(-1, 1);
    const vr = video.videoWidth / video.videoHeight, cr = W / H;
    let sw = video.videoWidth, sh = video.videoHeight, sx = 0, sy = 0;
    if (vr > cr) { sw = sh * cr; sx = (video.videoWidth - sw) / 2; } else { sh = sw / cr; sy = (video.videoHeight - sh) / 2; }
    pip.filter = 'grayscale(1) contrast(1.2) brightness(.7)'; pip.drawImage(video, sx, sy, sw, sh, 0, 0, W, H); pip.filter = 'none';
    pip.restore();
    pip.fillStyle = 'rgba(0,229,255,.12)'; pip.fillRect(0, 0, W, H);
    // landmarks (map through same crop)
    const mx = (p) => W - ((p.x * video.videoWidth - sx) / sw) * W, my = (p) => ((p.y * video.videoHeight - sy) / sh) * H;
    for (const h of hands) {
      const lm = h.landmarks; if (!lm) continue;
      pip.strokeStyle = h.gesture === 'pinch' ? '#ffb43c' : h.gesture === 'fist' ? '#ff3b4e' : '#00e5ff'; pip.lineWidth = 2; pip.shadowColor = pip.strokeStyle; pip.shadowBlur = 8;
      pip.beginPath(); for (const [a, b] of BONES) { pip.moveTo(mx(lm[a]), my(lm[a])); pip.lineTo(mx(lm[b]), my(lm[b])); } pip.stroke();
      pip.fillStyle = '#e8fbff'; for (const p of lm) { pip.beginPath(); pip.arc(mx(p), my(p), 2.2, 0, 7); pip.fill(); }
      pip.shadowBlur = 0;
    }
  } else {
    pip.fillStyle = '#00e5ff'; pip.font = '12px "Share Tech Mono"'; pip.textAlign = 'center';
    pip.fillText(mode === 'sim' ? 'SIMULATION MODE · MOUSE INPUT' : 'NO OPTICAL FEED', W / 2, H / 2);
  }
  // scanline overlay
  pip.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < H; y += 3) pip.fillRect(0, y, W, 1);
}

// ---------------------------------------------------------------- waveform + telemetry
const wave = $('waveform').getContext('2d');
function drawWave(t) {
  const W = 420, H = 56, e = scene.energy;
  wave.clearRect(0, 0, W, H);
  for (let k = 0; k < 3; k++) {
    wave.beginPath(); wave.strokeStyle = k === 0 ? 'rgba(255,180,60,.9)' : `rgba(0,229,255,${0.7 - k * 0.2})`; wave.lineWidth = k === 0 ? 1.5 : 1;
    for (let x = 0; x <= W; x += 3) {
      const env = Math.sin((x / W) * Math.PI);
      const y = H / 2 + env * (Math.sin(x * 0.04 + t * (3 + k) + k) * (6 + e * 18) + Math.sin(x * 0.13 - t * 5) * (2 + e * 8)) * (1 - k * 0.25);
      x ? wave.lineTo(x, y) : wave.moveTo(x, y);
    }
    wave.stroke();
  }
}
function telemetry() {
  $('teleScale').textContent = `${scene.scale.toFixed(2)}×`; $('barScale').style.width = `${(scene.scale / 3.2) * 100}%`;
  const rx = Math.round((scene.rot.x * 180) / Math.PI), ry = Math.round(((((scene.rot.y * 180) / Math.PI) % 360) + 360) % 360);
  $('teleRot').textContent = `${rx}° / ${ry}°`; $('barRot').style.width = `${(ry / 360) * 100}%`;
  const en = Math.min(100, Math.round(scene.energy * 100)); $('teleEnergy').textContent = `${en}%`; $('barEnergy').style.width = `${en}%`;
}

// ---------------------------------------------------------------- mouse simulation mode
const sim = { x: innerWidth / 2, y: innerHeight / 2, down: false, button: 0, shift: false, alt: false, active: false };
function simHands() {
  if (!sim.active) return [];
  let g = 'point';
  if (sim.down && sim.button === 0) g = drawMode ? 'point' : 'pinch';
  else if (drawMode) g = 'none';
  if (sim.down && sim.button === 2) g = 'fist';
  if (sim.shift) g = 'open';
  const p = { x: sim.x, y: sim.y };
  const changed = g !== sim.g; if (changed) { sim.prev = sim.g; sim.g = g; sim.since = performance.now(); }
  return [{ id: 1, gesture: g, changed, held: (performance.now() - sim.since) / 1000, cursor: p, pinchPoint: p, palm: p }];
}
addEventListener('mousemove', (e) => { sim.x = e.clientX; sim.y = e.clientY; sim.shift = e.shiftKey; });
addEventListener('mousedown', (e) => { if (mode !== 'sim' || e.target.closest('.hud-btn')) return; sim.down = true; sim.button = e.button; });
addEventListener('mouseup', () => { sim.down = false; });
addEventListener('contextmenu', (e) => mode === 'sim' && e.preventDefault());
addEventListener('keydown', (e) => { sim.shift = e.shiftKey; if (mode !== 'sim') return; if (e.key === ' ') selectHologram(scene.current + 1); if (e.key === 'h') celebrate('heart'); if (e.key === 't') celebrate('thumbsup'); if (e.key === 'd') actions.draw(document.querySelector('[data-action=draw]')); });
addEventListener('keyup', (e) => { sim.shift = e.shiftKey; });
addEventListener('wheel', (e) => { if (mode === 'sim') scene.targetScale = Math.min(3.2, Math.max(0.35, scene.targetScale * (e.deltaY > 0 ? 0.92 : 1.08))); }, { passive: true });
addEventListener('pointerdown', () => sfx.ensure(), { once: true });

// ---------------------------------------------------------------- main loop
let last = performance.now(), fpsAcc = 0, fpsN = 0, injected = null;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  let hands = [];
  if (injected && now < injected.until) hands = engine.update(injected.raw, innerWidth, innerHeight, dt);
  else if (mode === 'camera' && tracker) hands = engine.update(tracker.update(), innerWidth, innerHeight, dt);
  else if (mode === 'sim') hands = simHands();
  if (mode !== 'booting') interact(hands, dt);
  scene.update(dt);
  fx.update(dt);
  if (mode !== 'booting') { drawPip(hands); drawWave(now / 1000); telemetry(); }
  $('handCount').textContent = hands.length;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { $('fps').textContent = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  window.HUD.lastHands = hands;
  requestAnimationFrame(frame);
}
setInterval(() => { $('clock').textContent = new Date().toTimeString().slice(0, 8); }, 500);

// Test / debug hook: inject raw landmark sets for a duration.
window.HUD = { scene, engine, ctl, fx, selectHologram, celebrate, get drawMode() { return drawMode; }, inject(raw, ms = 500) { injected = { raw, until: performance.now() + ms }; }, get mode() { return mode; } };

// ---------------------------------------------------------------- boot sequence
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bar = (p) => ($('bootBar').style.width = `${p}%`);
function enterHud(newMode) {
  mode = newMode;
  sim.active = newMode === 'sim';
  $('boot').classList.add('gone'); $('hud').classList.remove('hidden');
  $('trackerName').textContent = newMode === 'sim' ? 'MOUSE·SIM' : tracker.name;
  sfx.boot();
  toast(newMode === 'sim' ? 'SIMULATION MODE ACTIVE' : 'GESTURE CONTROL ONLINE');
  log(newMode === 'sim' ? 'Mouse: move=point · drag=grab · right-drag=gravity · shift=repulsor · wheel=zoom · H=heart · T=thumbs up · D=air draw' : 'All systems nominal. Raise your hand, sir.');
}
async function boot() {
  requestAnimationFrame(frame);
  const params = new URLSearchParams(location.search);
  const steps = ['Initialising holographic projection matrix', 'Compiling shader pipeline', 'Spooling particle field (14,000 units)', 'Calibrating bloom optics'];
  for (let i = 0; i < steps.length; i++) { log(steps[i], 'ok'); bar((i + 1) * 12); await sleep(260); }
  if (params.has('sim')) { bar(100); await sleep(300); return enterHud('sim'); }
  await connectCamera(params.has('legacy'));
}
async function connectCamera(preferLegacy) {
  $('bootActions').classList.add('hidden');
  try {
    log('Requesting optical sensor access…'); bar(55);
    await startCamera(video);
    log(`Optical sensor online (${video.videoWidth}×${video.videoHeight})`, 'ok'); bar(70);
    if (!tracker) {
      tracker = new HandTracker(video, log);
      log('Loading neural hand-tracking engine…');
      await tracker.init({ preferLegacy });
    }
    log(`Tracking engine ready: ${tracker.name}`, 'ok'); bar(100);
    await sleep(500);
    enterHud('camera');
  } catch (e) {
    console.error(e);
    const denied = e?.name === 'NotAllowedError';
    log(denied ? 'Camera permission denied' : `Sensor fault: ${e?.message || e}`, 'warn'); sfx.alert();
    $('bootMsg').textContent = denied
      ? 'Camera access was blocked. Allow the camera in your browser (address-bar camera icon) and retry — or explore with the mouse.'
      : `Could not start hand tracking: ${e?.message || e}. You can retry, or explore with the mouse.`;
    $('bootActions').classList.remove('hidden');
  }
}
$('btnRetry').onclick = () => connectCamera(false);
$('btnSim').onclick = () => enterHud('sim');
boot();
