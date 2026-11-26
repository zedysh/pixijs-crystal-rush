// Procedural sound: every cue is synthesised with Web Audio, so there are no licensed files to
// clear. Swap any cue for a Howler audio sprite later without touching the game code.
type Cue = 'chip' | 'tick' | 'close' | 'strike' | 'shatter' | 'land' | 'win' | 'bigwin' | 'lose' | 'undo';

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rollSrc: AudioBufferSourceNode | null = null;
  enabled = true;

  /** Browsers only start audio from a user gesture. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 1.5;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  private ready() {
    return this.enabled && this.ctx && this.master && this.ctx.state === 'running' ? this.ctx : null;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, glideTo?: number) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, filter: BiquadFilterType, freq: number, at = 0, q = 1) {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  play(cue: Cue, intensity = 1) {
    switch (cue) {
      case 'chip':
        this.hiss(0.05, 0.5, 'bandpass', 3800, 0, 4);
        this.tone(2300, 0.06, 'triangle', 0.18);
        this.tone(3100, 0.05, 'sine', 0.1, 0.015);
        break;
      case 'undo':
        this.tone(900, 0.08, 'triangle', 0.12, 0, 500);
        break;
      case 'tick':
        this.tone(1250, 0.05, 'square', 0.05);
        break;
      case 'close':
        this.tone(140, 0.35, 'sine', 0.5, 0, 60);
        this.hiss(0.25, 0.18, 'lowpass', 900);
        break;
      case 'strike':
        this.hiss(0.5, 0.55, 'highpass', 1800 + intensity * 400);
        this.tone(1800, 0.32, 'sawtooth', 0.16, 0, 120);
        this.tone(70, 0.5, 'sine', 0.45, 0.02, 40);
        break;
      case 'shatter':
        for (let i = 0; i < 5; i++) this.tone(2600 + Math.random() * 2600, 0.12 + Math.random() * 0.15, 'sine', 0.07, 0.03 + i * 0.025);
        this.hiss(0.18, 0.25, 'highpass', 6000, 0.02);
        break;
      case 'land':
        this.hiss(0.06, 0.6, 'bandpass', 2200, 0, 6);
        this.tone(1600, 0.08, 'triangle', 0.14);
        break;
      case 'win':
        [0, 4, 7, 12].forEach((s, i) => this.tone(523.25 * 2 ** (s / 12), 0.35, 'triangle', 0.16, i * 0.07));
        break;
      case 'bigwin':
        [0, 4, 7, 11, 12, 16, 19, 24].forEach((s, i) => this.tone(392 * 2 ** (s / 12), 0.6, 'triangle', 0.15, i * 0.09));
        [0, 7, 12].forEach((s) => this.tone(196 * 2 ** (s / 12), 1.6, 'sine', 0.12, 0.7));
        this.hiss(1.2, 0.08, 'highpass', 7000, 0.6);
        break;
      case 'lose':
        this.tone(330, 0.22, 'sine', 0.06, 0, 260);
        break;
    }
  }

  /** Ball rolling: filtered noise that slows and fades as the ball settles. */
  startRoll(durationMs: number) {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    this.stopRoll();
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2.5;
    const t = ctx.currentTime;
    const end = t + durationMs / 1000;
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(380, end);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.06, end - 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t);
    src.stop(end + 0.05);
    this.rollSrc = src;
  }

  stopRoll() {
    try { this.rollSrc?.stop(); } catch { /* already stopped */ }
    this.rollSrc = null;
  }
}

export const sfx = new Sfx();
