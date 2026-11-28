import type { LanternSnapshot, LanternState, VigilSnapshot } from '../shared/types.ts';
import { paintBackdrop } from './backdrop.ts';
import { dims, drawGlow, drawLantern, type LanternGeometry } from './lantern.ts';
import { LOOKS, cloneLook, easeLook, type Look } from './look.ts';
import { GLYPH, statusLine } from './words.ts';
import { SERIF, clamp, formatDuration, formatDurationEn, hashString, lerp, makeNoise, mulberry32, rgba, type RGB } from './util.ts';

type ParticleKind = 'wisp' | 'paper' | 'smoke' | 'ember' | 'ring' | 'ripple';

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  rot: number;
  vr: number;
  phase: number;
  color: RGB;
}

interface View {
  data: LanternSnapshot;
  state: LanternState;
  look: Look;
  noise: (x: number) => number;
  noise2: (x: number) => number;
  hangFrac: number;
  phase: number;
  x: number;
  born: number;
  emit: number;
  burstLeft: number;
  /** Seconds until the next alarm ring while calling. */
  ringIn: number;
  /** World-space centre of the body, updated each frame for particles. */
  cx: number;
  cy: number;
  /** Screen box covering the lantern and its caption, for pointer hits. */
  box: Box;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const WATER = 0.84;

export class Scene {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly views = new Map<string, View>();
  private particles: Particle[] = [];
  private W = 0;
  private H = 0;
  private t = 0;
  private last = 0;
  private alert = 0;
  private serverOffset = 0;
  private readonly rand = Math.random;
  private readonly canvas: HTMLCanvasElement;
  private readonly bg = document.createElement('canvas');
  private focusId: string | undefined;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.resize();
    // Coalesce bursts of resize events (window drags) into one repaint per frame.
    let pending = 0;
    addEventListener('resize', () => {
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        this.resize();
      });
    });
    for (let i = 0; i < 48; i++) this.spawnEmber(true);
  }

  get count(): number {
    return this.views.size;
  }

  start(): void {
    const frame = (now: number) => {
      const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
      this.last = now;
      this.step(dt);
      this.draw();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  sync(snap: VigilSnapshot): void {
    this.serverOffset = snap.serverTime - Date.now();
    const seen = new Set<string>();
    for (const l of snap.lanterns) {
      seen.add(l.id);
      const v = this.views.get(l.id);
      if (!v) {
        const seed = hashString(l.id);
        const r = mulberry32(seed);
        this.views.set(l.id, {
          data: l,
          state: l.state,
          look: { ...cloneLook(LOOKS[l.state]), intensity: 0 },
          noise: makeNoise(seed),
          noise2: makeNoise(seed ^ 0x9e3779b9),
          hangFrac: r(),
          phase: r() * Math.PI * 2,
          x: this.W / 2,
          born: this.t,
          emit: 0,
          burstLeft: 0,
          ringIn: 0,
          cx: this.W / 2,
          cy: this.H / 2,
          box: { x0: 0, y0: 0, x1: 0, y1: 0 },
        });
      } else {
        v.data = l;
        if (v.state !== l.state) this.transition(v, l.state);
      }
    }
    for (const id of this.views.keys()) if (!seen.has(id)) this.views.delete(id);
  }

  /** The lantern under a screen point, if any. */
  pick(x: number, y: number): string | undefined {
    for (const v of this.views.values()) {
      const b = v.box;
      if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return v.data.id;
    }
    return undefined;
  }

  /** Where a lantern is on screen, so a card can sit beside it. */
  boxOf(id: string): Box | undefined {
    return this.views.get(id)?.box;
  }

  /** Brighten one lantern while the pointer is on it or its card is open. */
  setFocus(id: string | undefined): void {
    this.focusId = id;
  }

  private transition(v: View, to: LanternState): void {
    v.state = to;
    if (to === 'done') {
      v.burstLeft = 2.5;
      for (let i = 0; i < 26; i++) this.spawnPaper(v, true);
    }
    if (to === 'ended') {
      v.burstLeft = 4;
      for (let i = 0; i < 10; i++) this.spawnSmoke(v);
    }
  }

  private resize(): void {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.W = innerWidth;
    this.H = innerHeight;
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.canvas.style.width = `${this.W}px`;
    this.canvas.style.height = `${this.H}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // The static scenery is painted once per size, not every frame.
    this.bg.width = this.canvas.width;
    this.bg.height = this.canvas.height;
    const b = this.bg.getContext('2d');
    if (b) {
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintBackdrop(b, this.W, this.H, this.ropeY(), this.waterY());
    }
  }

  private waterY(): number {
    return this.H * WATER;
  }

  private ropeY(): number {
    return Math.max(64, this.H * 0.105);
  }

  /** The lanterns hang from a straight beam; kept as a method so callers stay unchanged. */
  private ropeAt(_x: number): number {
    return this.ropeY();
  }

  private lanternSize(): number {
    const n = Math.max(1, this.views.size);
    const byHeight = (this.H * 0.8 - this.ropeY() - 90) / 2.35;
    const byWidth = this.W / ((n + 1) * 1.15);
    return clamp(Math.min(230, byHeight, byWidth), 56, 230);
  }

  private step(dt: number): void {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 2.6);
    const ordered = [...this.views.values()];
    const n = ordered.length;
    const size = this.lanternSize();

    ordered.forEach((v, i) => {
      const targetX = (this.W * (i + 1)) / (n + 1);
      v.x = lerp(v.x, targetX, 1 - Math.exp(-dt * 3));
      v.look = easeLook(v.look, LOOKS[v.state], k);

      const g = this.geometry(v, size);
      const d = dims(g);
      const ay = this.ropeAt(v.x);
      const angle = this.angle(v);
      const bodyMid = d.top + d.h * 0.5;
      v.cx = v.x - Math.sin(angle) * bodyMid;
      v.cy = ay + Math.cos(angle) * bodyMid;
      const half = Math.max(d.w * 0.6, Math.min((this.W / (n + 1)) * 0.47, 110));
      v.box = { x0: v.x - half, y0: ay + d.top - d.cap, x1: v.x + half, y1: ay + d.bottom + d.cap + d.tassel + 90 };

      if (v.state === 'calling') {
        v.emit += dt * 2.6;
        while (v.emit >= 1) {
          v.emit -= 1;
          this.spawnWisp(v, d.h);
        }
        v.ringIn -= dt;
        if (v.ringIn <= 0) {
          v.ringIn = 1.7;
          this.spawnRing(v, d.w);
        }
      } else {
        v.ringIn = 0;
      }
      if (v.burstLeft > 0) {
        v.burstLeft -= dt;
        v.emit += dt * (v.state === 'done' ? 5 : 3);
        while (v.emit >= 1) {
          v.emit -= 1;
          if (v.state === 'done') this.spawnPaper(v, false);
          else if (v.state === 'ended') this.spawnSmoke(v);
        }
      }
    });

    const anyCalling = ordered.some((v) => v.state === 'calling');
    this.alert = lerp(this.alert, anyCalling ? 1 : 0, 1 - Math.exp(-dt * 2));

    for (const p of this.particles) {
      p.age += dt;
      if (p.kind === 'ring') {
        p.size += dt * 110;
      } else if (p.kind === 'ripple') {
        p.size += dt * 46;
      } else if (p.kind === 'paper') {
        p.vy = Math.min(p.vy + 40 * dt, 70);
        p.x += (p.vx + Math.sin(this.t * 2.2 + p.phase) * 28) * dt;
      } else if (p.kind === 'wisp') {
        p.x += (p.vx + Math.sin(this.t * 3 + p.phase) * 18) * dt;
        p.size += dt * 9;
      } else {
        p.x += p.vx * dt;
        if (p.kind === 'smoke') p.size += dt * 14;
      }
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life && p.y < this.H + 40 && p.y > -80);
    let embers = 0;
    for (const p of this.particles) if (p.kind === 'ember') embers++;
    while (embers++ < 48) this.spawnEmber(false);
  }

  private geometry(v: View, size: number): LanternGeometry {
    return { size, hang: size * (0.3 + v.hangFrac * 0.45) };
  }

  private angle(v: View): number {
    const base = v.look.sway * Math.sin(this.t * 1.1 + v.phase);
    const gust = v.state === 'calling' ? v.look.sway * 0.6 * v.noise2(this.t * 1.7) : 0;
    return base + gust;
  }

  private light(v: View): number {
    const birth = clamp((this.t - v.born) / 2.2, 0, 1);
    const ease = 1 - (1 - birth) * (1 - birth);
    let f = 1 + v.look.flicker * v.noise(this.t * v.look.flickerSpeed * 3);
    if (v.state === 'calling' && v.noise2(this.t * 2.4) > 0.55) f *= 0.55; // guttering
    if (v.data.id === this.focusId) f *= 1.15;
    return Math.max(0, v.look.intensity * f * ease);
  }

  private draw(): void {
    const { ctx, W, H } = this;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.bg, 0, 0, W, H);

    // A calling lantern washes the whole sky with cold light
    if (this.alert > 0.01) {
      const pulse = 0.75 + 0.25 * Math.sin(this.t * 2.6);
      const wash = ctx.createLinearGradient(0, 0, 0, this.waterY());
      wash.addColorStop(0, rgba([80, 230, 210], 0.02 * this.alert * pulse));
      wash.addColorStop(1, rgba([80, 230, 210], 0.14 * this.alert * pulse));
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, W, this.waterY());
    }

    this.drawFog(0.6);

    const size = this.lanternSize();
    const views = [...this.views.values()];
    for (const v of views) this.drawReflection(v, size);
    for (const v of views) this.drawBeamGlow(v, size);
    for (const v of views) {
      const g = this.geometry(v, size);
      const pose = {
        angle: this.angle(v),
        tassel: -this.angle(v) * 0.6 + 0.03 * Math.sin(this.t * 2 + v.phase),
        light: this.light(v),
        glyph: GLYPH[v.state],
        lean: v.noise2(this.t * (0.9 + v.look.flickerSpeed * 0.8) + 40),
        lick: v.noise(this.t * (1.4 + v.look.flickerSpeed) + 90),
      };
      ctx.save();
      ctx.translate(v.x, this.ropeAt(v.x));
      drawGlow(ctx, g, v.look, pose);
      drawLantern(ctx, g, v.look, pose);
      this.drawHook();
      ctx.restore();
    }

    this.drawParticles();
    this.drawFog(1);
    for (const v of views) this.drawCaption(v, size);
  }

  /** Small gold ring on the beam that the lantern string loops through. */
  private drawHook(): void {
    const { ctx } = this;
    ctx.strokeStyle = 'rgba(214,170,84,0.9)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -1, 4.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  /** Warm (or cold) light thrown up onto the beam by each flame. */
  private drawBeamGlow(v: View, size: number): void {
    const L = this.light(v);
    if (L <= 0.02) return;
    const { ctx } = this;
    const r = size * 0.9;
    const y = this.ropeAt(v.x);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(v.x, y, 0, v.x, y, r);
    g.addColorStop(0, rgba(v.look.glow, 0.22 * L));
    g.addColorStop(1, rgba(v.look.glow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(v.x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }

  /** The flame's colour on the water below: a pool of light plus a shimmering column. */
  private drawReflection(v: View, size: number): void {
    const L = this.light(v);
    if (L <= 0.02) return;
    const { ctx, H } = this;
    const wy = this.waterY();
    const d = dims(this.geometry(v, size));
    const look = v.look;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(v.x, wy + 6);
    ctx.scale(1, 0.2);
    const R = d.w * (1.5 + 0.5 * L);
    const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    pool.addColorStop(0, rgba(look.glow, 0.34 * L));
    pool.addColorStop(0.5, rgba(look.glow, 0.1 * L));
    pool.addColorStop(1, rgba(look.glow, 0));
    ctx.fillStyle = pool;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const depth = H - wy;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const y = wy + 5 + f * (depth - 8);
      const w = d.w * 0.9 * (1 - f * 0.5) * (0.55 + 0.45 * Math.sin(this.t * 1.6 + i * 1.3 + v.phase));
      const x = v.x + Math.sin(this.t * 2.1 + i * 0.9 + v.phase) * (3 + f * 10);
      ctx.fillStyle = rgba(look.flame, 0.22 * L * (1 - f));
      ctx.fillRect(x - w / 2, y, w, 1.5 + f * 1.5);
    }
    ctx.restore();
  }

  private drawFog(layer: number): void {
    const { ctx, W, H } = this;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const speed = (0.012 + i * 0.006) * layer;
      const x = ((this.t * speed * W + i * W * 0.4) % (W * 1.6)) - W * 0.3;
      const y = H * (0.72 + i * 0.09);
      const r = W * (0.35 + i * 0.08);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(120,108,140,${0.05 * layer})`);
      g.addColorStop(1, 'rgba(120,108,140,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  private drawParticles(): void {
    const { ctx } = this;
    for (const p of this.particles) {
      const life = p.age / p.life;
      if (p.kind === 'ring') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(p.color, Math.pow(1 - life, 1.6) * 0.5);
        ctx.lineWidth = 1.5 + (1 - life) * 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      if (p.kind === 'ripple') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(p.color, Math.pow(1 - life, 1.5) * 0.45);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.size, p.size * 0.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      if (p.kind === 'paper') {
        const a = (1 - life) * 0.9;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(this.t * 3 + p.phase)));
        ctx.fillStyle = rgba(p.color, a);
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        const s = p.size * 0.38;
        ctx.rect(-s, -s, s * 2, s * 2);
        ctx.fill('evenodd');
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.globalCompositeOperation = p.kind === 'smoke' ? 'source-over' : 'lighter';
      const a =
        p.kind === 'wisp'
          ? Math.sin(Math.PI * life) * 0.55
          : p.kind === 'smoke'
            ? (1 - life) * 0.16
            : (0.35 + 0.35 * Math.sin(this.t * 4 + p.phase)) * (1 - life);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
      g.addColorStop(0, rgba(p.color, a));
      g.addColorStop(1, rgba(p.color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      ctx.restore();
    }
  }

  private drawCaption(v: View, size: number): void {
    const { ctx } = this;
    const d = dims(this.geometry(v, size));
    const y = this.ropeAt(v.x) + d.bottom + d.cap + d.tassel + 30;
    const l = v.data;
    const status = statusLine(l);
    const accent: RGB =
      v.state === 'calling' ? [140, 245, 225] : v.state === 'done' ? [245, 205, 120] : [222, 200, 160];
    const fade = v.state === 'ended' ? 0.45 : 1;
    const colW = this.W / (this.views.size + 1);
    const maxW = Math.max(60, colW * 0.94);
    const roomy = colW >= 150;

    ctx.save();
    ctx.textBaseline = 'alphabetic';

    // Name, with a dark halo so it stays readable over fog and water
    ctx.textAlign = 'center';
    ctx.font = `700 ${Math.round(clamp(size * 0.1, 13, 21))}px ${SERIF}`;
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = rgba([240, 226, 192], 0.96 * fade);
    ctx.fillText(l.label, v.x, y, maxW);
    ctx.shadowBlur = 0;
    if (l.id === this.focusId) {
      const nw = Math.min(ctx.measureText(l.label).width, maxW) / 2 + 6;
      const line = ctx.createLinearGradient(v.x - nw, 0, v.x + nw, 0);
      line.addColorStop(0, 'rgba(217,178,106,0)');
      line.addColorStop(0.5, 'rgba(217,178,106,0.85)');
      line.addColorStop(1, 'rgba(217,178,106,0)');
      ctx.fillStyle = line;
      ctx.fillRect(v.x - nw, y + 5, nw * 2, 1);
    }

    // Status pill. The calling pill pulses so the state reads without sound.
    const calling = v.state === 'calling';
    const pulse = calling ? 0.5 + 0.5 * Math.sin(this.t * 4.2) : 0;
    const pf = Math.round(clamp(size * 0.072, 11, 15));
    ctx.font = `600 ${pf}px ${SERIF}`;
    const tw = Math.min(ctx.measureText(status.zh).width, Math.max(30, maxW - 40));
    const ph = pf + 12;
    const pw = tw + 38;
    const px = v.x - pw / 2;
    const py = y + 10;
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, ph / 2);
    ctx.fillStyle = rgba(accent, (0.09 + 0.12 * pulse) * fade);
    ctx.fill();
    if (calling) {
      ctx.shadowColor = rgba(accent, 0.9);
      ctx.shadowBlur = 10 + 12 * pulse;
    }
    ctx.strokeStyle = rgba(accent, (0.38 + 0.45 * pulse) * fade);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = rgba(accent, (0.75 + 0.25 * pulse) * fade);
    ctx.beginPath();
    ctx.arc(px + ph / 2 + 2, py + ph / 2, 2.6 + pulse * 1.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = rgba(accent, 0.98 * fade);
    ctx.fillText(status.zh, px + ph / 2 + 12, py + ph / 2 + pf * 0.36, tw);
    ctx.textAlign = 'center';

    if (!roomy) {
      ctx.restore();
      return;
    }
    ctx.fillStyle = rgba(accent, 0.6 * fade);
    ctx.font = `italic ${Math.round(clamp(size * 0.058, 10, 12))}px Georgia, serif`;
    const now = Date.now() + this.serverOffset;
    const waited = l.waitingSince ? ` · ${formatDurationEn(now - l.waitingSince)}` : '';
    ctx.fillText(status.en + waited + (l.simulated ? ' · simulated' : ''), v.x, py + ph + 17, maxW);

    const detail = this.detail(l);
    if (detail) {
      ctx.fillStyle = rgba([176, 162, 136], 0.82 * fade);
      ctx.font = `${Math.round(clamp(size * 0.058, 10, 12))}px ${SERIF}`;
      ctx.fillText(detail, v.x, py + ph + 34, maxW);
    }
    ctx.restore();
  }

  private detail(l: LanternSnapshot): string {
    const now = Date.now() + this.serverOffset;
    if ((l.state === 'calling' || l.state === 'done') && l.waitingSince) {
      const waited = `已候 ${formatDuration(now - l.waitingSince)}`;
      return l.state === 'calling' && l.toolHint ? `${waited} · ${l.toolHint}` : waited;
    }
    if (l.state === 'working') return l.toolHint ?? l.prompt ?? '';
    if (l.state === 'idle') return l.prompt ?? '';
    return '';
  }

  private spawnRing(v: View, w: number): void {
    const base = { vx: 0, vy: 0, age: 0, rot: 0, vr: 0, phase: 0, color: [120, 250, 228] as RGB };
    this.particles.push({ ...base, kind: 'ring', x: v.cx, y: v.cy, life: 2.6, size: w * 0.45 });
    this.particles.push({ ...base, kind: 'ripple', x: v.x, y: this.waterY() + 12 + this.rand() * 14, life: 3.2, size: 18 });
  }

  private spawnWisp(v: View, h: number): void {
    const towardCentre = (this.W / 2 - v.cx) * 0.06;
    this.particles.push({
      kind: 'wisp',
      x: v.cx + (this.rand() - 0.5) * h * 0.3,
      y: v.cy - h * 0.2,
      vx: towardCentre + (this.rand() - 0.5) * 24,
      vy: -14 - this.rand() * 20,
      age: 0,
      life: 3.2 + this.rand() * 1.6,
      size: 8 + this.rand() * 8,
      rot: 0,
      vr: 0,
      phase: this.rand() * 10,
      color: [120, 250, 228],
    });
  }

  private spawnPaper(v: View, burst: boolean): void {
    const spread = burst ? 160 : 90;
    this.particles.push({
      kind: 'paper',
      x: v.cx + (this.rand() - 0.5) * spread,
      y: v.cy - (burst ? 40 + this.rand() * 120 : 160 + this.rand() * 60),
      vx: (this.rand() - 0.5) * (burst ? 80 : 30),
      vy: burst ? -30 - this.rand() * 40 : 10,
      age: 0,
      life: 5 + this.rand() * 2,
      size: 4 + this.rand() * 4,
      rot: this.rand() * Math.PI,
      vr: (this.rand() - 0.5) * 4,
      phase: this.rand() * 10,
      color: [224, 188, 98],
    });
  }

  private spawnSmoke(v: View): void {
    this.particles.push({
      kind: 'smoke',
      x: v.cx + (this.rand() - 0.5) * 20,
      y: v.cy - 20,
      vx: (this.rand() - 0.5) * 12,
      vy: -18 - this.rand() * 16,
      age: 0,
      life: 4 + this.rand() * 2,
      size: 10 + this.rand() * 10,
      rot: 0,
      vr: 0,
      phase: 0,
      color: [120, 112, 120],
    });
  }

  private spawnEmber(anywhere: boolean): void {
    this.particles.push({
      kind: 'ember',
      x: this.rand() * this.W,
      y: anywhere ? this.rand() * this.H : this.H + 10,
      vx: (this.rand() - 0.5) * 6,
      vy: -6 - this.rand() * 12,
      age: anywhere ? this.rand() * 10 : 0,
      life: 14 + this.rand() * 10,
      size: 1.5 + this.rand() * 2.5,
      rot: 0,
      vr: 0,
      phase: this.rand() * 10,
      color: [255, 150, 80],
    });
  }
}
