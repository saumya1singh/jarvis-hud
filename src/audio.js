// Tiny synthesized UI sound kit (no audio files needed).
export class Sfx {
  constructor() { this.enabled = true; this.ctx = null; }
  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
      this.master = this.ctx.createGain(); this.master.gain.value = 0.18; this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  tone(freq, dur = 0.12, type = 'sine', vol = 1, slideTo = null, delay = 0) {
    if (!this.enabled) return; const ctx = this.ensure(); if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  click() { this.tone(1800, 0.06, 'square', 0.25); this.tone(2600, 0.05, 'sine', 0.3, null, 0.03); }
  hover() { this.tone(1200, 0.04, 'sine', 0.15); }
  grab() { this.tone(420, 0.12, 'triangle', 0.5, 680); }
  release() { this.tone(680, 0.1, 'triangle', 0.35, 380); }
  swap() { this.tone(180, 0.5, 'sawtooth', 0.25, 900); this.tone(900, 0.35, 'sine', 0.35, 1800, 0.12); }
  boot() { [440, 660, 880, 1320].forEach((f, i) => this.tone(f, 0.18, 'sine', 0.4, null, i * 0.09)); }
  love() { [523, 659, 784, 1047].forEach((f, i) => { this.tone(f, 0.9, 'sine', 0.35, null, i * 0.11); this.tone(f * 2, 0.5, 'triangle', 0.08, null, i * 0.11); }); }
  triumph() { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.25, 'square', 0.18, null, i * 0.08)); this.tone(1047, 0.9, 'sawtooth', 0.15, 1568, 0.34); }
  alert() { this.tone(880, 0.12, 'square', 0.2); this.tone(660, 0.12, 'square', 0.2, null, 0.14); }
}
