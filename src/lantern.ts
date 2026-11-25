import type { Look } from './look.ts';
import { SERIF, rgba, type RGB } from './util.ts';

export interface LanternGeometry {
  /** Body height in px; every other size derives from it. */
  size: number;
  /** Length of the string from the rope to the top cap. */
  hang: number;
}

export interface LanternPose {
  angle: number;
  tassel: number;
  /** Flame brightness this frame, after flicker (0 = dark). */
  light: number;
  glyph: string;
}

export function dims(g: LanternGeometry) {
  const h = g.size;
  const w = h * 0.78;
  const cap = h * 0.08;
  const top = g.hang + cap; // body top, in local coords
  return { h, w, cap, top, bottom: top + h, tassel: h * 0.42, neck: w * 0.56 };
}

const WOOD: RGB = [43, 27, 18];
const TRIM: RGB = [196, 150, 72];

function bodyPath(ctx: CanvasRenderingContext2D, w: number, neck: number, y0: number, y1: number) {
  const bulge = w / 2 + w * 0.08;
  const h = y1 - y0;
  ctx.beginPath();
  ctx.moveTo(-neck / 2, y0);
  ctx.bezierCurveTo(-bulge, y0 + h * 0.12, -bulge, y1 - h * 0.12, -neck / 2, y1);
  ctx.lineTo(neck / 2, y1);
  ctx.bezierCurveTo(bulge, y1 - h * 0.12, bulge, y0 + h * 0.12, neck / 2, y0);
  ctx.closePath();
}

function cap(ctx: CanvasRenderingContext2D, cx: number, y: number, width: number, height: number, light: number) {
  const g = ctx.createLinearGradient(0, y, 0, y + height);
  g.addColorStop(0, rgba(WOOD, 1, 1.4 + light * 0.3));
  g.addColorStop(1, rgba(WOOD, 1, 0.7));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(cx - width / 2, y, width, height, height * 0.35);
  ctx.fill();
  ctx.strokeStyle = rgba(TRIM, 0.35 + light * 0.25);
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Soft halo around the lantern. Call with the context already translated to the anchor. */
export function drawGlow(ctx: CanvasRenderingContext2D, g: LanternGeometry, look: Look, pose: LanternPose) {
  if (pose.light <= 0.01) return;
  const d = dims(g);
  ctx.save();
  ctx.rotate(pose.angle);
  const cy = d.top + d.h * 0.55;
  const r = d.w * (1.6 + pose.light * 1.1);
  const grad = ctx.createRadialGradient(0, cy, d.w * 0.2, 0, cy, r);
  grad.addColorStop(0, rgba(look.glow, 0.34 * pose.light));
  grad.addColorStop(0.35, rgba(look.glow, 0.12 * pose.light));
  grad.addColorStop(1, rgba(look.glow, 0));
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = grad;
  ctx.fillRect(-r, cy - r, r * 2, r * 2);
  ctx.restore();
}

/** The lantern itself, hanging from (0, 0). */
export function drawLantern(ctx: CanvasRenderingContext2D, g: LanternGeometry, look: Look, pose: LanternPose) {
  const d = dims(g);
  const L = pose.light;
  ctx.save();
  ctx.rotate(pose.angle);

  // String
  ctx.strokeStyle = 'rgba(70,52,40,0.9)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, g.hang);
  ctx.stroke();

  // Paper body lit from inside
  const cy = d.top + d.h * 0.56;
  bodyPath(ctx, d.w, d.neck, d.top, d.bottom);
  const fill = ctx.createRadialGradient(0, cy, 0, 0, cy, d.w * 0.82);
  const hot: RGB = [
    look.paper[0] * 0.55 + look.flame[0] * 0.45,
    look.paper[1] * 0.55 + look.flame[1] * 0.45,
    look.paper[2] * 0.55 + look.flame[2] * 0.45,
  ];
  fill.addColorStop(0, rgba(hot, 1, 0.35 + L * 0.75));
  fill.addColorStop(0.5, rgba(look.paper, 1, 0.3 + L * 0.55));
  fill.addColorStop(1, rgba(look.paper, 1, 0.12 + L * 0.2));
  ctx.fillStyle = fill;
  ctx.fill();

  ctx.save();
  bodyPath(ctx, d.w, d.neck, d.top, d.bottom);
  ctx.clip();

  // Top and bottom shading for volume
  const shade = ctx.createLinearGradient(0, d.top, 0, d.bottom);
  shade.addColorStop(0, 'rgba(0,0,0,0.45)');
  shade.addColorStop(0.22, 'rgba(0,0,0,0)');
  shade.addColorStop(0.78, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = shade;
  ctx.fillRect(-d.w, d.top, d.w * 2, d.h);

  // Bamboo ribs
  ctx.strokeStyle = rgba(look.ink, 0.22 + L * 0.08);
  ctx.lineWidth = Math.max(1, d.h * 0.006);
  const mid = (d.top + d.bottom) / 2;
  for (let i = -3; i <= 3; i++) {
    const xEnd = (i / 3.6) * (d.neck / 2);
    const xMid = (i / 3.6) * (d.w / 2) * 1.08;
    ctx.beginPath();
    ctx.moveTo(xEnd, d.top);
    ctx.quadraticCurveTo(2 * xMid - xEnd, mid, xEnd, d.bottom);
    ctx.stroke();
  }

  // Painted character
  if (pose.glyph) {
    ctx.fillStyle = rgba(look.ink, 0.62);
    ctx.font = `700 ${Math.round(d.h * 0.36)}px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pose.glyph, 0, mid + d.h * 0.02);
  }
  ctx.restore();

  // Flame core shining through the paper
  if (L > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const core = ctx.createRadialGradient(0, cy + d.h * 0.05, 0, 0, cy + d.h * 0.05, d.w * 0.32);
    core.addColorStop(0, rgba(look.flame, 0.55 * L));
    core.addColorStop(1, rgba(look.flame, 0));
    ctx.fillStyle = core;
    bodyPath(ctx, d.w, d.neck, d.top, d.bottom);
    ctx.fill();
    ctx.restore();
  }

  // Wooden caps
  cap(ctx, 0, d.top - d.cap, d.neck * 1.12, d.cap, L);
  cap(ctx, 0, d.bottom, d.neck * 1.12, d.cap, L);

  // Tassel, lagging behind the swing
  const ty = d.bottom + d.cap;
  ctx.translate(0, ty);
  ctx.rotate(pose.tassel);
  const red = mixTassel(look);
  ctx.fillStyle = rgba(red, 1, 0.6 + L * 0.4);
  ctx.beginPath();
  ctx.arc(0, d.w * 0.05, d.w * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(red, 0.9, 0.55 + L * 0.35);
  ctx.lineWidth = 1.2;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 0.6, d.w * 0.09);
    ctx.lineTo(i * 1.6, d.tassel);
    ctx.stroke();
  }
  ctx.restore();
}

function mixTassel(look: Look): RGB {
  // Tassels stay red unless the paper itself has gone pale or gold.
  return [look.paper[0] * 0.5 + 90, look.paper[1] * 0.35 + 10, look.paper[2] * 0.35 + 10];
}
