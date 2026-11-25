import { clamp, makeNoise, mulberry32 } from './util.ts';

/**
 * Paints everything that never changes between frames (sky, moon, ridges,
 * pagoda, water, temple eave) once into an offscreen canvas.
 * The context must already be scaled to CSS pixels.
 */
export function paintBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number, ropeY: number, waterY: number): void {
  ctx.fillStyle = '#060509';
  ctx.fillRect(0, 0, W, H);
  sky(ctx, W, waterY);
  stars(ctx, W, waterY);
  moon(ctx, W, H);

  ridge(ctx, W, waterY, H * 0.2, W * 0.22, 11, 'rgba(58,42,72,0.9)', 'rgba(34,24,46,0.95)');
  const mid = ridge(ctx, W, waterY, H * 0.13, W * 0.15, 29, '#1f1629', '#130d1c');
  pagoda(ctx, W * 0.115, mid(W * 0.115), clamp(H * 0.012, 6, 14));
  ridge(ctx, W, waterY, H * 0.06, W * 0.1, 47, '#0e0a13', '#08060b');

  // Horizon haze
  const haze = ctx.createLinearGradient(0, waterY - H * 0.1, 0, waterY);
  haze.addColorStop(0, 'rgba(150,100,120,0)');
  haze.addColorStop(1, 'rgba(150,100,120,0.16)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, waterY - H * 0.1, W, H * 0.1);

  water(ctx, W, H, waterY);
  eave(ctx, W, ropeY);
}

function sky(ctx: CanvasRenderingContext2D, W: number, waterY: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, waterY);
  g.addColorStop(0, '#04030a');
  g.addColorStop(0.5, '#110b19');
  g.addColorStop(1, '#2b1b26');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, waterY);
}

function stars(ctx: CanvasRenderingContext2D, W: number, waterY: number): void {
  const r = mulberry32(7);
  for (let i = 0; i < 110; i++) {
    const x = r() * W;
    const y = r() * waterY * 0.62;
    const s = r() < 0.12 ? 1.6 : 0.9;
    ctx.fillStyle = `rgba(225,225,245,${(0.12 + r() * 0.35).toFixed(3)})`;
    ctx.fillRect(x, y, s, s);
  }
}

function moon(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const cx = W * 0.94;
  const cy = H * 0.3;
  const r = clamp(H * 0.055, 26, 60);
  const halo = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 7);
  halo.addColorStop(0, 'rgba(190,200,235,0.2)');
  halo.addColorStop(1, 'rgba(190,200,235,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(cx - r * 7, cy - r * 7, r * 14, r * 14);

  const disc = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  disc.addColorStop(0, 'rgba(244,240,228,0.92)');
  disc.addColorStop(1, 'rgba(196,196,214,0.8)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(130,130,160,0.2)';
  for (const [dx, dy, rx, ry] of [
    [-0.3, -0.1, 0.34, 0.26],
    [0.28, 0.22, 0.26, 0.2],
    [0.1, -0.4, 0.18, 0.12],
  ]) {
    ctx.beginPath();
    ctx.ellipse(cx + dx * r, cy + dy * r, rx * r, ry * r, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function ridge(
  ctx: CanvasRenderingContext2D,
  W: number,
  base: number,
  amp: number,
  scale: number,
  seed: number,
  top: string,
  bottom: string,
): (x: number) => number {
  const n = makeNoise(seed);
  const y = (x: number) => base - amp * (0.5 + 0.5 * n(x / scale));
  ctx.beginPath();
  ctx.moveTo(0, base + 2);
  for (let x = 0; x <= W + 4; x += 4) ctx.lineTo(x, y(x));
  ctx.lineTo(W, base + 2);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, base - amp, 0, base);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fill();
  return y;
}

function pagoda(ctx: CanvasRenderingContext2D, x: number, yBase: number, u: number): void {
  ctx.fillStyle = '#0a0710';
  let y = yBase + u * 0.4;
  ctx.fillRect(x - u * 3.2, y - u * 0.6, u * 6.4, u * 0.7);
  y -= u * 0.6;
  const windows: number[] = [];
  for (let i = 0; i < 5; i++) {
    const bw = u * (3.6 - i * 0.5);
    const bh = u * 1.1;
    ctx.fillStyle = '#0a0710';
    ctx.fillRect(x - bw / 2, y - bh, bw, bh);
    windows.push(y - bh * 0.55);
    y -= bh;
    const ew = bw / 2 + u * (1.2 - i * 0.08);
    ctx.beginPath();
    ctx.moveTo(x - ew, y - u * 0.5);
    ctx.quadraticCurveTo(x - ew * 0.7, y + u * 0.15, x - ew * 0.3, y + u * 0.1);
    ctx.lineTo(x + ew * 0.3, y + u * 0.1);
    ctx.quadraticCurveTo(x + ew * 0.7, y + u * 0.15, x + ew, y - u * 0.5);
    ctx.quadraticCurveTo(x, y - u * 0.95, x - ew, y - u * 0.5);
    ctx.fill();
    y -= u * 0.3;
  }
  ctx.fillRect(x - u * 0.09, y - u * 2.2, u * 0.18, u * 2.3);
  ctx.fillStyle = 'rgba(255,170,90,0.55)';
  for (const wy of windows) ctx.fillRect(x - u * 0.12, wy - u * 0.2, u * 0.24, u * 0.4);
}

function water(ctx: CanvasRenderingContext2D, W: number, H: number, waterY: number): void {
  const g = ctx.createLinearGradient(0, waterY, 0, H);
  g.addColorStop(0, '#2a1d2c');
  g.addColorStop(0.18, '#120c17');
  g.addColorStop(1, '#050408');
  ctx.fillStyle = g;
  ctx.fillRect(0, waterY, W, H - waterY);

  const line = ctx.createLinearGradient(0, 0, W, 0);
  line.addColorStop(0, 'rgba(210,170,190,0)');
  line.addColorStop(0.5, 'rgba(210,170,190,0.28)');
  line.addColorStop(1, 'rgba(210,170,190,0)');
  ctx.fillStyle = line;
  ctx.fillRect(0, waterY, W, 1.5);

  const r = mulberry32(99);
  for (let i = 0; i < 140; i++) {
    const f = Math.pow(r(), 1.6);
    const y = waterY + 4 + f * (H - waterY - 4);
    const w = 16 + r() * 110 * (0.4 + f);
    ctx.fillStyle = `rgba(215,195,225,${(0.02 + r() * 0.05).toFixed(3)})`;
    ctx.fillRect(r() * W, y, w, 1);
  }
}

/** Temple eave with drip tiles, and the painted beam the lanterns hang from. */
function eave(ctx: CanvasRenderingContext2D, W: number, ropeY: number): void {
  const eh = ropeY - 14;
  const roofH = eh * 0.62;

  const roof = ctx.createLinearGradient(0, 0, 0, roofH);
  roof.addColorStop(0, '#221311');
  roof.addColorStop(1, '#0d0809');
  ctx.fillStyle = roof;
  ctx.fillRect(0, 0, W, roofH);

  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  for (let x = 0; x <= W; x += 14) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, roofH);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,210,150,0.05)';
  ctx.beginPath();
  for (let x = 7; x <= W; x += 14) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, roofH);
  }
  ctx.stroke();

  for (let x = 7; x < W + 14; x += 14) {
    ctx.beginPath();
    ctx.arc(x, roofH, 7, 0, Math.PI);
    ctx.fillStyle = '#2c1912';
    ctx.fill();
    ctx.strokeStyle = 'rgba(196,150,72,0.3)';
    ctx.stroke();
  }

  const b0 = roofH + 6;
  const b1 = ropeY - 6;
  const beam = ctx.createLinearGradient(0, b0, 0, b1);
  beam.addColorStop(0, '#4d2e1d');
  beam.addColorStop(1, '#1c100a');
  ctx.fillStyle = beam;
  ctx.fillRect(0, b0, W, b1 - b0);
  ctx.fillStyle = 'rgba(196,150,72,0.55)';
  ctx.fillRect(0, b0, W, 1.2);
  ctx.fillRect(0, b1 - 1.2, W, 1.2);

  const my = (b0 + b1) / 2;
  const s = Math.max(2.5, (b1 - b0) * 0.16);
  ctx.strokeStyle = 'rgba(196,150,72,0.32)';
  ctx.beginPath();
  for (let x = 18; x < W; x += 36) {
    ctx.moveTo(x, my - s);
    ctx.lineTo(x + s, my);
    ctx.lineTo(x, my + s);
    ctx.lineTo(x - s, my);
    ctx.closePath();
  }
  ctx.stroke();

  const shadow = ctx.createLinearGradient(0, b1, 0, b1 + 16);
  shadow.addColorStop(0, 'rgba(0,0,0,0.5)');
  shadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, b1, W, 16);
}
