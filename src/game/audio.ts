// Sound. Two sources mixed on one Web Audio graph:
//  - sampled chip sounds from one audio sprite (Kenney "Casino Audio", CC0): one request, one
//    decode, played as offsets into a single buffer;
//  - everything else (lightning, ball, wins, room tone) synthesised, so there is nothing to
//    download for it.
// A generated-impulse reverb glues both into the same room. Nothing here blocks the first frame:
// the sprite is fetched when the browser is idle and decoded on the first user gesture.
import spriteUrl from '../assets/audio/sfx.mp3';
import spriteMap from '../assets/audio/sfx.json';

type Cue =
  | 'chip'
  | 'stack'
  | 'undo'
  | 'sweep'
  | 'collect'
  | 'tick'
  | 'close'
  | 'charge'
  | 'strike'
  | 'shatter'
  | 'land'
  | 'win'
  | 'bigwin'
  | 'lose'
  | 'ui';
type Sample = keyof typeof spriteMap;

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private sprite: AudioBuffer | null = null;
  private spriteData: Promise<ArrayBuffer> | null = null;
  private rollSrc: AudioBufferSourceNode | null = null;
  private pad: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private on = true;

  get enabled() {
    return this.on;
  }
  set enabled(v: boolean) {
    this.on = v;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(v ? 0.6 : 0, this.ctx.currentTime, 0.05);
  }

  /** Start downloading the sprite without touching the audio hardware. */
  preload() {
    this.spriteData ??= fetch(spriteUrl).then((r) => r.arrayBuffer());
    this.spriteData.catch(() => {
      this.spriteData = null;
    });
  }

  /** Browsers only start audio from a user gesture. */
  unlock() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    // Older Safari only has the prefixed constructor.
    const globals = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctx = globals.AudioContext ?? globals.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 0.6 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.dry = ctx.createGain();
    this.dry.connect(this.master);

    // white noise for hits, rolls and the reverb impulse
    const len = Math.floor(ctx.sampleRate * 1.5);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // reverb: exponentially decaying stereo noise is a serviceable hall
    const irLen = Math.floor(ctx.sampleRate * 2.2);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / irLen) ** 2.6;
    }
    const verb = ctx.createConvolver();
    verb.buffer = ir;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.5;
    this.wet.connect(verb).connect(this.master);

    this.preload();
    this.spriteData
      ?.then((buf) => ctx.decodeAudioData(buf.slice(0)))
      .then((b) => {
        this.sprite = b;
      })
      .catch(() => undefined);
    this.startPad();
  }

  private ready() {
    return this.on && this.ctx && this.dry && this.ctx.state === 'running' ? this.ctx : null;
  }

  /** Route a node to the dry bus and, optionally, some of it to the reverb. */
  private out(node: AudioNode, send = 0) {
    if (!this.dry) return;
    node.connect(this.dry);
    if (send > 0 && this.wet && this.ctx) {
      const g = this.ctx.createGain();
      g.gain.value = send;
      node.connect(g).connect(this.wet);
    }
  }

  private sample(name: Sample, vol = 1, rate = 1, send = 0.12, at = 0) {
    const ctx = this.ready();
    if (!ctx || !this.sprite) return false;
    const [offset, dur] = spriteMap[name];
    const src = ctx.createBufferSource();
    src.buffer = this.sprite;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    this.out(g, send);
    src.start(ctx.currentTime + at, offset, dur);
    return true;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, glideTo?: number, send = 0) {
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
    o.connect(g);
    this.out(g, send);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, vol: number, filter: BiquadFilterType, freq: number, at = 0, q = 1, send = 0, sweepTo?: number) {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g);
    this.out(g, send);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  /** Rising air and a climbing fifth over `dur` seconds: the crystal gathering light. */
  private swell(dur: number) {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 5;
    f.frequency.setValueAtTime(350, t);
    f.frequency.exponentialRampToValueAtTime(5200, t + dur);
    src.connect(f).connect(g);
    for (const base of [110, 165]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(base, t);
      o.frequency.exponentialRampToValueAtTime(base * 2, t + dur);
      const og = ctx.createGain();
      og.gain.value = 0.25;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + dur + 0.15);
    }
    this.out(g, 0.6);
    src.start(t);
    src.stop(t + dur + 0.15);
  }

  /** A bell: a few inharmonic partials with long tails into the reverb. */
  private bell(freq: number, vol: number, at = 0, dur = 1.2) {
    [1, 2.01, 3.03, 4.2].forEach((m, i) => this.tone(freq * m, dur / (1 + i * 0.6), 'sine', vol / (1 + i * 1.4), at, undefined, 0.5));
  }

  play(cue: Cue, intensity = 1) {
    const vary = 0.94 + Math.random() * 0.12;
    switch (cue) {
      case 'chip':
        if (!this.sample(pick(['chip1', 'chip2', 'chip3'] as const), 0.9, vary)) {
          this.hiss(0.05, 0.5, 'bandpass', 3800, 0, 4);
          this.tone(2300, 0.06, 'triangle', 0.18);
        }
        break;
      case 'stack':
        if (!this.sample(pick(['stack1', 'stack2', 'stack3'] as const), 0.9, vary)) this.tone(2000, 0.08, 'triangle', 0.16);
        break;
      case 'undo':
        if (!this.sample(pick(['handle1', 'handle2'] as const), 0.7, vary)) this.tone(900, 0.08, 'triangle', 0.12, 0, 500);
        break;
      case 'sweep':
        this.sample('sweep', 0.8, vary, 0.2);
        break;
      case 'collect':
        this.sample('collide1', 0.9, 1, 0.2);
        this.sample('collide2', 0.8, 1.08, 0.2, 0.09);
        this.sample('stack2', 0.8, 1, 0.2, 0.2);
        break;
      case 'ui':
        this.tone(1500, 0.05, 'sine', 0.07);
        break;
      case 'tick':
        this.tone(1250, 0.05, 'square', 0.045);
        this.tone(2500, 0.03, 'sine', 0.03);
        break;
      case 'close':
        this.tone(140, 0.45, 'sine', 0.5, 0, 55, 0.3);
        this.hiss(0.3, 0.16, 'lowpass', 900, 0, 1, 0.3);
        this.bell(392, 0.07, 0.02, 1.4);
        break;
      case 'charge':
        this.swell(intensity);
        break;
      case 'strike':
        this.hiss(0.5, 0.5, 'highpass', 1800 + intensity * 400, 0, 1, 0.45);
        this.tone(1900, 0.3, 'sawtooth', 0.14, 0, 110, 0.4);
        this.tone(68, 0.6, 'sine', 0.5, 0.01, 38, 0.2); // sub thump
        this.hiss(0.9, 0.12, 'lowpass', 420, 0.05, 1, 0.5); // thunder tail
        break;
      case 'shatter':
        for (let i = 0; i < 6; i++)
          this.tone(2400 + Math.random() * 3200, 0.14 + Math.random() * 0.2, 'sine', 0.06, 0.02 + i * 0.022, undefined, 0.6);
        this.bell(1568 * (0.9 + intensity * 0.12), 0.07, 0.03, 0.9);
        this.hiss(0.16, 0.2, 'highpass', 6500, 0.02, 1, 0.4);
        break;
      case 'land':
        this.hiss(0.05, 0.55, 'bandpass', 2400, 0, 7, 0.15);
        this.tone(1700, 0.07, 'triangle', 0.13, 0, 1200, 0.15);
        break;
      case 'win':
        [0, 4, 7, 12].forEach((s, i) => this.bell(523.25 * 2 ** (s / 12), 0.12, i * 0.08, 1.1));
        break;
      case 'bigwin':
        [0, 4, 7, 11, 12, 16, 19, 24].forEach((s, i) => this.bell(392 * 2 ** (s / 12), 0.11, i * 0.09, 1.6));
        [0, 7, 12, 16].forEach((s) => this.tone(196 * 2 ** (s / 12), 2.2, 'triangle', 0.07, 0.72, undefined, 0.6));
        this.tone(49, 1.2, 'sine', 0.4, 0.72, 40, 0.2);
        this.hiss(1.6, 0.07, 'highpass', 7000, 0.6, 1, 0.6);
        break;
      case 'lose':
        this.tone(330, 0.25, 'sine', 0.05, 0, 250, 0.3);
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
    f.frequency.setValueAtTime(1500, t);
    f.frequency.exponentialRampToValueAtTime(380, end);
    // the ball passes the listener once per lap: a slowing tremolo sells the rotation
    const lap = ctx.createOscillator();
    const lapDepth = ctx.createGain();
    lap.frequency.setValueAtTime(3.2, t);
    lap.frequency.exponentialRampToValueAtTime(0.6, end);
    lapDepth.gain.value = 0.07;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.06, end - 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    lap.connect(lapDepth).connect(g.gain);
    src.connect(f).connect(g);
    this.out(g, 0.2);
    src.start(t);
    lap.start(t);
    src.stop(end + 0.05);
    lap.stop(end + 0.05);
    this.rollSrc = src;
  }

  stopRoll() {
    try {
      this.rollSrc?.stop();
    } catch {
      /* already stopped */
    }
    this.rollSrc = null;
  }

  /** Room tone: a quiet, slowly breathing minor chord. It opens up while the crystal strikes. */
  private startPad() {
    const ctx = this.ctx;
    if (!ctx || !this.wet || !this.dry || this.pad) return;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 4);
    for (const [freq, detune] of [
      [110, -6],
      [110, 7],
      [164.81, -4],
      [220, 5],
      [261.63, -5],
      [329.63, 4],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq;
      o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = freq < 200 ? 0.5 : 0.28;
      // each voice drifts at its own slow rate, so the chord never sits still
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 0.05 + Math.random() * 0.12;
      depth.gain.value = 0.18;
      lfo.connect(depth).connect(g.gain);
      o.connect(g).connect(filter);
      o.start();
      lfo.start();
    }
    filter.connect(gain);
    gain.connect(this.dry);
    const send = ctx.createGain();
    send.gain.value = 0.8;
    gain.connect(send).connect(this.wet);
    this.pad = { gain, filter };
  }

  /** 0 = resting room, 1 = full tension. */
  tension(level: number, seconds = 0.6) {
    if (!this.ctx || !this.pad) return;
    const t = this.ctx.currentTime;
    this.pad.filter.frequency.setTargetAtTime(520 + level * 1900, t, seconds / 3);
    this.pad.gain.gain.setTargetAtTime(0.05 + level * 0.05, t, seconds / 3);
  }
}

/** The game's one sound engine. Safe to call before the first tap: sounds are skipped until audio is unlocked. */
export const sfx = new Sfx();
