export type RGB = readonly [number, number, number];

export const SERIF = '"Noto Serif SC","Source Han Serif SC","Songti SC","STSong","SimSun",serif';
/** Brush-style face for the painted characters; falls back to SERIF where no Kai face is installed. */
export const KAI = '"KaiTi","KaiTi_GB2312","STKaiti","Kaiti SC","楷体","AR PL UKai CN",' + SERIF;
export const MONO = 'ui-monospace,"Cascadia Mono",Consolas,monospace';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function mix(a: RGB, b: RGB, t: number): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function rgba(c: RGB, a = 1, k = 1): string {
  const r = clamp(Math.round(c[0] * k), 0, 255);
  const g = clamp(Math.round(c[1] * k), 0, 255);
  const b = clamp(Math.round(c[2] * k), 0, 255);
  return `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`;
}

/** Deterministic PRNG so each lantern keeps its own flicker and hang length. */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Smooth 1-D value noise in [-1, 1], two octaves. */
export function makeNoise(seed: number): (x: number) => number {
  const rand = mulberry32(seed);
  const v = new Float32Array(256);
  for (let i = 0; i < 256; i++) v[i] = rand() * 2 - 1;
  const one = (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return lerp(v[i & 255], v[(i + 1) & 255], u);
  };
  return (x) => one(x) * 0.7 + one(x * 2.3 + 17) * 0.3;
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}分${s % 60}秒`;
  return `${Math.floor(m / 60)}时${m % 60}分`;
}

export function formatDurationEn(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** Language-neutral clock for the HUD: 0:08, 2:10, 1:05:00. */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}