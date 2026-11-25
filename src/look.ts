import type { LanternState } from '../shared/types.ts';
import { lerp, mix, type RGB } from './util.ts';

/** Everything about a lantern's appearance that eases between states. */
export interface Look {
  paper: RGB;
  flame: RGB;
  glow: RGB;
  ink: RGB;
  intensity: number;
  flicker: number;
  flickerSpeed: number;
  sway: number;
}

export const LOOKS: Record<LanternState, Look> = {
  idle: {
    paper: [150, 38, 28],
    flame: [255, 170, 90],
    glow: [255, 120, 60],
    ink: [30, 8, 4],
    intensity: 0.45,
    flicker: 0.06,
    flickerSpeed: 1,
    sway: 0.02,
  },
  working: {
    paper: [205, 52, 32],
    flame: [255, 200, 115],
    glow: [255, 140, 60],
    ink: [35, 8, 4],
    intensity: 0.95,
    flicker: 0.07,
    flickerSpeed: 1.2,
    sway: 0.03,
  },
  // A pale funeral lantern with a cold flame: the agent is calling you.
  calling: {
    paper: [205, 238, 228],
    flame: [150, 255, 235],
    glow: [80, 225, 205],
    ink: [18, 70, 64],
    intensity: 0.85,
    flicker: 0.34,
    flickerSpeed: 3.4,
    sway: 0.09,
  },
  done: {
    paper: [238, 172, 62],
    flame: [255, 232, 160],
    glow: [255, 196, 90],
    ink: [90, 40, 0],
    intensity: 1.05,
    flicker: 0.04,
    flickerSpeed: 0.8,
    sway: 0.02,
  },
  ended: {
    paper: [42, 26, 22],
    flame: [80, 60, 50],
    glow: [0, 0, 0],
    ink: [20, 12, 10],
    intensity: 0,
    flicker: 0,
    flickerSpeed: 0.5,
    sway: 0.01,
  },
};

export function cloneLook(l: Look): Look {
  return { ...l, paper: [...l.paper], flame: [...l.flame], glow: [...l.glow], ink: [...l.ink] };
}

export function easeLook(cur: Look, target: Look, k: number): Look {
  return {
    paper: mix(cur.paper, target.paper, k),
    flame: mix(cur.flame, target.flame, k),
    glow: mix(cur.glow, target.glow, k),
    ink: mix(cur.ink, target.ink, k),
    intensity: lerp(cur.intensity, target.intensity, k),
    flicker: lerp(cur.flicker, target.flicker, k),
    flickerSpeed: lerp(cur.flickerSpeed, target.flickerSpeed, k),
    sway: lerp(cur.sway, target.sway, k),
  };
}
