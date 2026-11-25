// All sounds are synthesised with Web Audio, so there are no asset files.
type Partial = readonly [ratio: number, gain: number, decay: number];

const BELL: Partial[] = [
  [1, 0.5, 1.6],
  [2.76, 0.24, 0.9],
  [5.4, 0.12, 0.5],
  [8.93, 0.06, 0.3],
];
const BOWL: Partial[] = [
  [1, 0.42, 4.2],
  [2.01, 0.2, 3.1],
  [2.93, 0.12, 2.3],
  [4.1, 0.06, 1.6],
];

export class Bells {
  private ctx?: AudioContext;
  private master?: GainNode;
  private muted = false;

  get ready(): boolean {
    return !!this.ctx;
  }

  /** Must run inside a user gesture (browsers block audio before one). */
  unlock(): void {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(this.ctx.destination);
    this.wind();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Copper hand bell, struck twice: the agent is calling you. */
  bell(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.strike(1240, BELL, t, 0.5);
    this.strike(1244, BELL, t + 0.2, 0.4);
  }

  /** Singing bowl: the agent has finished. */
  bowl(): void {
    if (!this.ctx) return;
    this.strike(392, BOWL, this.ctx.currentTime, 0.45);
  }

  /** Soft breath of air: a lantern lights or goes out. */
  breath(up: boolean): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(1.2);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(up ? 300 : 1400, t);
    bp.frequency.exponentialRampToValueAtTime(up ? 1400 : 250, t + 1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 1.2);
  }

  private strike(freq: number, partials: Partial[], when: number, level: number): void {
    const ctx = this.ctx!;
    for (const [ratio, gain, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(gain * level, when + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
      osc.connect(g).connect(this.master!);
      osc.start(when);
      osc.stop(when + decay + 0.05);
    }
  }

  /** Low night wind under everything. */
  private wind(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(6, true);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = ctx.createGain();
    depth.gain.value = 0.03;
    lfo.connect(depth).connect(g.gain);
    src.connect(lp).connect(g).connect(this.master!);
    src.start();
    lfo.start();
  }

  private noiseBuffer(seconds: number, brown = false): AudioBuffer {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      } else {
        data[i] = white;
      }
    }
    return buf;
  }
}
