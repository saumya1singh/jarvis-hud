// Full-screen 2D effects layered between the 3D scene and the HUD:
// heart rain, confetti, shockwaves, celebration banners and Air Draw strokes.

function heartPath(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y - s * 0.1, x - s * 0.5, y + s * 0.25);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.55, x - s * 0.15, y + s * 0.75, x, y + s * 0.95);
  ctx.bezierCurveTo(x + s * 0.15, y + s * 0.75, x + s * 0.5, y + s * 0.55, x + s * 0.5, y + s * 0.25);
  ctx.bezierCurveTo(x + s * 0.5, y - s * 0.1, x, y, x, y + s * 0.3);
  ctx.closePath();
}

// Sample an emoji / glyph into a cloud of target points (for particle morphs).
export function sampleGlyph(glyph, { size = 220, world = 5.6, fallback = null } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `${size * 0.8}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  x.fillText(glyph, size / 2, size / 2 + size * 0.05);
  let pts = read(x, size, world);
  if (pts.length < 200 && fallback) {
    x.clearRect(0, 0, size, size); x.fillStyle = '#ffb43c';
    x.font = `900 ${size * 0.32}px Orbitron, sans-serif`; x.fillText(fallback, size / 2, size / 2);
    pts = read(x, size, world);
  }
  return pts;
}
function read(x, size, world) {
  const d = x.getImageData(0, 0, size, size).data, pts = [];
  for (let py = 0; py < size; py += 2) for (let px = 0; px < size; px += 2) {
    const i = (py * size + px) * 4;
    if (d[i + 3] > 140) pts.push({ x: (px / size - 0.5) * world, y: -(py / size - 0.5) * world, r: d[i] / 255, g: d[i + 1] / 255, b: d[i + 2] / 255 });
  }
  return pts;
}

// Parametric filled heart (crisper than an emoji for the main effect).
export function heartPoints(n = 3000, scale = 2.3) {
  const pts = [];
  const col = () => { const p = Math.random(); return { r: 1, g: 0.15 + p * 0.35, b: 0.35 + p * 0.35 }; };
  // outline (parametric) for a crisp edge
  for (let i = 0; i < n * 0.3; i++) {
    const t = Math.random() * Math.PI * 2;
    const hx = 16 * Math.sin(t) ** 3 / 16, hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
    pts.push({ x: hx * scale, y: hy * scale + 0.4, ...col() });
  }
  // uniform interior via rejection sampling of (x²+y²-1)³ - x²y³ <= 0
  while (pts.length < n) {
    const x = (Math.random() * 2 - 1) * 1.2, y = Math.random() * 2.5 - 1.3;
    const a = x * x + y * y - 1;
    if (a * a * a - x * x * y * y * y <= 0) pts.push({ x: x * scale * 0.88, y: y * scale * 0.88 + 0.25, ...col() });
  }
  return pts;
}

export class FX {
  constructor(canvas) {
    this.c = canvas; this.x = canvas.getContext('2d');
    this.items = []; this.rings = []; this.strokes = []; this.current = null; this.drawFade = 1;
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const dpr = Math.min(devicePixelRatio, 2);
    this.c.width = innerWidth * dpr; this.c.height = innerHeight * dpr; this.x.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  hearts(cx = innerWidth / 2, cy = innerHeight / 2) {
    for (let i = 0; i < 110; i++) {
      const fromBottom = i < 70;
      this.items.push({
        type: 'heart',
        x: fromBottom ? Math.random() * innerWidth : cx + (Math.random() - 0.5) * 60,
        y: fromBottom ? innerHeight + 40 + Math.random() * 400 : cy,
        vx: fromBottom ? (Math.random() - 0.5) * 40 : (Math.random() - 0.5) * 900,
        vy: fromBottom ? -(160 + Math.random() * 260) : -(Math.random() * 700 + 100),
        g: fromBottom ? 0 : 520, s: 18 + Math.random() * 46, life: 0, max: 3.2 + Math.random() * 1.8,
        wob: Math.random() * 6, hue: 330 + Math.random() * 30, rot: (Math.random() - 0.5) * 0.6,
      });
    }
    this.rings.push({ x: cx, y: cy, r: 10, life: 0, color: '255,70,140' }, { x: cx, y: cy, r: 10, life: -0.15, color: '255,140,190' });
  }

  confetti(cx = innerWidth / 2, cy = innerHeight / 2) {
    const colors = ['#ffb43c', '#00e5ff', '#ffffff', '#ffd76a', '#ff3b4e', '#5dff9e'];
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI * 2, sp = 300 + Math.random() * 900;
      this.items.push({ type: 'conf', x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 300, g: 900, s: 6 + Math.random() * 8,
        life: 0, max: 2.4 + Math.random() * 1.4, spin: Math.random() * 10, color: colors[i % colors.length], rot: Math.random() * 6 });
    }
    for (let i = 0; i < 3; i++) this.rings.push({ x: cx, y: cy, r: 10, life: -i * 0.12, color: '255,180,60' });
  }

  // ---- Air Draw
  drawPoint(p) {
    if (!this.current) { this.current = { pts: [], hue: (performance.now() / 20) % 360 }; this.strokes.push(this.current); }
    const last = this.current.pts[this.current.pts.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 2) this.current.pts.push({ x: p.x, y: p.y });
    this.drawFade = 1;
  }
  endStroke() { this.current = null; }
  clearDrawing() { if (this.strokes.length) this.clearing = 1; }

  update(dt) {
    const x = this.x; x.clearRect(0, 0, innerWidth, innerHeight);
    // strokes
    if (this.clearing) { this.clearing -= dt * 2.2; if (this.clearing <= 0) { this.clearing = 0; this.strokes = []; this.current = null; } }
    const alpha = this.clearing ? Math.max(0, this.clearing) : 1;
    x.lineCap = 'round'; x.lineJoin = 'round';
    for (const s of this.strokes) {
      if (s.pts.length < 2) continue;
      for (const [w, a, blur] of [[14, 0.25, 30], [5, 0.95, 12], [2, 1, 0]]) {
        x.strokeStyle = blur ? `hsla(${s.hue},100%,60%,${a * alpha})` : `rgba(255,255,255,${alpha})`;
        x.lineWidth = w; x.shadowColor = `hsl(${s.hue},100%,60%)`; x.shadowBlur = blur;
        x.beginPath(); x.moveTo(s.pts[0].x, s.pts[0].y);
        for (let i = 1; i < s.pts.length - 1; i++) { const m = { x: (s.pts[i].x + s.pts[i + 1].x) / 2, y: (s.pts[i].y + s.pts[i + 1].y) / 2 }; x.quadraticCurveTo(s.pts[i].x, s.pts[i].y, m.x, m.y); }
        x.lineTo(s.pts[s.pts.length - 1].x, s.pts[s.pts.length - 1].y); x.stroke();
      }
    }
    x.shadowBlur = 0;
    // rings
    this.rings = this.rings.filter((r) => (r.life += dt) < 1.1);
    for (const r of this.rings) {
      if (r.life < 0) continue;
      const e = r.life / 1.1, rad = 20 + e * Math.max(innerWidth, innerHeight) * 0.6;
      x.strokeStyle = `rgba(${r.color},${(1 - e) * 0.8})`; x.lineWidth = 3 + (1 - e) * 10;
      x.shadowColor = `rgb(${r.color})`; x.shadowBlur = 25; x.beginPath(); x.arc(r.x, r.y, rad, 0, Math.PI * 2); x.stroke();
    }
    x.shadowBlur = 0;
    // particles
    this.items = this.items.filter((p) => (p.life += dt) < p.max);
    for (const p of this.items) {
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const fade = Math.min(1, (p.max - p.life) / 0.6) * Math.min(1, p.life / 0.15);
      if (p.type === 'heart') {
        const wx = Math.sin(p.life * 3 + p.wob) * 18;
        x.save(); x.translate(p.x + wx, p.y); x.rotate(p.rot + Math.sin(p.life * 2 + p.wob) * 0.2);
        const g = x.createLinearGradient(0, 0, 0, p.s); g.addColorStop(0, `hsla(${p.hue},100%,72%,${fade})`); g.addColorStop(1, `hsla(${p.hue - 10},100%,48%,${fade})`);
        x.fillStyle = g; x.shadowColor = `hsla(${p.hue},100%,60%,${fade})`; x.shadowBlur = 20;
        heartPath(x, 0, -p.s / 2, p.s); x.fill(); x.restore();
      } else {
        p.vx *= 0.99; p.rot += p.spin * dt;
        x.save(); x.translate(p.x, p.y); x.rotate(p.rot); x.globalAlpha = fade; x.fillStyle = p.color;
        x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2 * Math.abs(Math.cos(p.life * p.spin))); x.restore();
      }
    }
    x.globalAlpha = 1; x.shadowBlur = 0;
  }
}
