// Turns raw 21-point hand landmarks into stable, smoothed gestures + cursors.

const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5);

// One-euro style adaptive smoothing for a 2D point.
class Smoother {
  constructor(minCutoff = 1.6, beta = 0.02) { this.minCutoff = minCutoff; this.beta = beta; this.x = null; this.dx = 0; this.dy = 0; }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(p, dt) {
    if (!this.x) { this.x = { ...p }; return this.x; }
    const vx = (p.x - this.x.x) / dt, vy = (p.y - this.x.y) / dt;
    const ad = Smoother.alpha(1.0, dt);
    this.dx += ad * (vx - this.dx); this.dy += ad * (vy - this.dy);
    const speed = Math.hypot(this.dx, this.dy);
    const a = Smoother.alpha(this.minCutoff + this.beta * speed, dt);
    this.x.x += a * (p.x - this.x.x); this.x.y += a * (p.y - this.x.y);
    return this.x;
  }
}

export function classify(lm, prevPinch = false) {
  const palm = d(lm[0], lm[9]) || 1e-3;
  const ext = (tip, pip) => d(lm[tip], lm[0]) > d(lm[pip], lm[0]) * 1.12;
  const index = ext(8, 6), middle = ext(12, 10), ring = ext(16, 14), pinky = ext(20, 18);
  const thumbOut = d(lm[4], lm[5]) / palm > 0.55;
  const pinchRatio = d(lm[4], lm[8]) / palm;
  const pinch = prevPinch ? pinchRatio < 0.48 : pinchRatio < 0.32; // hysteresis
  const extCount = index + middle + ring + pinky;

  // A fist also brings the thumb onto the index finger — tell it apart from a
  // pinch by how far the index fingertip is from the wrist.
  const indexReach = d(lm[8], lm[0]) / palm;
  const curledFist = extCount === 0 && indexReach < 1.1;

  // Thumbs up: fingers curled, thumb extended and pointing upward, tip well above the knuckles.
  const tdx = Math.abs(lm[4].x - lm[2].x), tdy = lm[2].y - lm[4].y;
  const thumbsUp = extCount === 0 && thumbOut && lm[4].y < lm[3].y && lm[3].y < lm[2].y &&
    (lm[5].y - lm[4].y) / palm > 0.45 && tdy > tdx * 1.2;

  let g = 'none';
  if (thumbsUp) g = 'thumbsup';
  else if (curledFist) g = 'fist';
  else if (pinch) g = 'pinch';
  else if (extCount === 0) g = 'fist';
  else if (extCount >= 4) g = 'open';
  else if (index && middle && !ring && !pinky) g = 'peace';
  else if (index && !middle && !ring && !pinky) g = 'point';
  else if (extCount >= 3) g = 'open';
  return { gesture: g, pinchRatio, palm };
}

export class GestureEngine {
  constructor() {
    this.hands = new Map(); // id -> state
    this.nextId = 1;
  }

  update(rawHands, w, h, dt) {
    dt = Math.max(dt, 1 / 240);
    const toScreen = (p) => ({ x: (1 - p.x) * w, y: p.y * h }); // mirror like a selfie
    const seen = new Set();
    const results = [];

    for (const raw of rawHands) {
      const lm = raw.landmarks;
      const wrist = toScreen(lm[0]);
      // Match to the closest existing track.
      let best = null, bestD = Infinity;
      for (const [id, s] of this.hands) {
        if (seen.has(id)) continue;
        const dd = Math.hypot(s.wrist.x - wrist.x, s.wrist.y - wrist.y);
        if (dd < bestD) { bestD = dd; best = id; }
      }
      let s;
      if (best !== null && bestD < w * 0.35) s = this.hands.get(best);
      else {
        s = { id: this.nextId++, cursor: new Smoother(), pinchS: new Smoother(1.2, 0.015), palmS: new Smoother(1.0, 0.01),
              candidate: 'none', candidateFrames: 0, gesture: 'none', since: performance.now(), pinch: false };
        this.hands.set(s.id, s);
      }
      seen.add(s.id);
      s.wrist = wrist;
      s.missing = 0;

      const c = classify(lm, s.pinch);
      s.pinch = c.gesture === 'pinch';
      // Debounce gesture changes (pinch reacts faster for responsiveness).
      if (c.gesture === s.candidate) s.candidateFrames++;
      else { s.candidate = c.gesture; s.candidateFrames = 1; }
      const need = c.gesture === 'pinch' || s.gesture === 'pinch' ? 2 : 4;
      if (s.candidateFrames >= need && s.gesture !== s.candidate) {
        s.prevGesture = s.gesture; s.gesture = s.candidate; s.since = performance.now(); s.changed = true;
      } else s.changed = false;

      const tip = s.cursor.filter(toScreen(lm[8]), dt);
      const pm = { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 };
      const pinchPt = s.pinchS.filter(toScreen(pm), dt);
      const pc = [0, 5, 9, 13, 17].reduce((a, i) => ({ x: a.x + lm[i].x / 5, y: a.y + lm[i].y / 5 }), { x: 0, y: 0 });
      const palm = s.palmS.filter(toScreen(pc), dt);

      results.push({
        id: s.id, gesture: s.gesture, changed: s.changed, prevGesture: s.prevGesture,
        held: (performance.now() - s.since) / 1000,
        cursor: { ...tip }, pinchPoint: { ...pinchPt }, palm: { ...palm },
        palmSize: c.palm * h, pinchRatio: c.pinchRatio, landmarks: lm, handedness: raw.handedness,
      });
    }
    // Drop tracks that vanished for a few frames.
    for (const [id, s] of this.hands) {
      if (!seen.has(id) && ++s.missing > 6) this.hands.delete(id);
    }
    return results.sort((a, b) => a.cursor.x - b.cursor.x);
  }
}
