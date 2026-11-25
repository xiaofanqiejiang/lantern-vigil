import './style.css';
import type { LanternSnapshot, VigilSnapshot } from '../shared/types.ts';
import { Scene } from './scene.ts';
import { Bells } from './audio.ts';
import { formatDuration } from './util.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const scene = new Scene($<HTMLCanvasElement>('#sky'));
const bells = new Bells();
const gate = $<HTMLDivElement>('#gate');
const empty = $<HTMLDivElement>('#empty');
const tLit = $<HTMLElement>('#t-lit');
const tSum = $<HTMLElement>('#t-sum');
const tWait = $<HTMLElement>('#t-wait');
const link = $<HTMLSpanElement>('#link');
const linkText = $<HTMLSpanElement>('#link-text');
const muteBtn = $<HTMLButtonElement>('#mute');

const BASE_TITLE = '守灵台 · Lantern Vigil';
let latest: VigilSnapshot | undefined;
let offset = 0;
const previous = new Map<string, string>();

scene.start();

// `#skip` hides the opening gate (for screenshots and recording); the first
// click anywhere still unlocks audio.
if (location.hash === '#skip') {
  gate.style.transition = 'none';
  gate.classList.add('gone');
  addEventListener('pointerdown', () => bells.unlock(), { once: true });
}

$<HTMLButtonElement>('#light').addEventListener('click', () => {
  bells.unlock();
  bells.breath(true);
  gate.classList.add('gone');
});

muteBtn.addEventListener('click', () => {
  bells.setMuted(!bells.isMuted);
  muteBtn.textContent = bells.isMuted ? '铃 · 关' : '铃 · 开';
  muteBtn.setAttribute('aria-pressed', String(bells.isMuted));
});

function key(l: LanternSnapshot): string {
  return `${l.state}:${l.reason ?? ''}`;
}

function onSnapshot(snap: VigilSnapshot): void {
  latest = snap;
  offset = snap.serverTime - Date.now();
  scene.sync(snap);

  const seen = new Set<string>();
  for (const l of snap.lanterns) {
    seen.add(l.id);
    const before = previous.get(l.id);
    const now = key(l);
    if (before === undefined) {
      if (l.state !== 'ended') bells.breath(true);
    } else if (before !== now) {
      if (l.state === 'calling') bells.bell();
      else if (l.state === 'done') bells.bowl();
      else if (l.state === 'ended') bells.breath(false);
    }
    previous.set(l.id, now);
  }
  for (const id of previous.keys()) if (!seen.has(id)) previous.delete(id);

  empty.classList.toggle('shown', snap.lanterns.length === 0);
  renderTotals();
}

function renderTotals(): void {
  if (!latest) return;
  const now = Date.now() + offset;
  let waitMs = 0;
  for (const l of latest.lanterns) waitMs += l.waitMs + (l.waitingSince ? now - l.waitingSince : 0);
  tLit.textContent = String(latest.totals.lit);
  tSum.textContent = String(latest.totals.summons);
  tWait.textContent = formatDuration(waitMs);
}

function calling(): LanternSnapshot[] {
  return latest?.lanterns.filter((l) => l.state === 'calling') ?? [];
}

// Keep ringing while any lantern is calling, and flash the tab title so the
// call reaches you even when this window is behind your editor.
setInterval(() => {
  renderTotals();
  const c = calling();
  document.body.classList.toggle('alert', c.length > 0);
  document.title = c.length ? (document.title.startsWith('【') ? BASE_TITLE : `【魂在唤你】${c[0].label}`) : BASE_TITLE;
}, 1000);
setInterval(() => {
  if (calling().length) bells.bell();
}, 7000);

function connect(): void {
  const es = new EventSource('/stream');
  es.onopen = () => {
    linkText.textContent = '已连 · live';
    link.classList.remove('lost');
  };
  es.onmessage = (e) => {
    try {
      onSnapshot(JSON.parse(e.data) as VigilSnapshot);
    } catch {
      /* ignore malformed frame */
    }
  };
  es.onerror = () => {
    linkText.textContent = '断线 · reconnecting';
    link.classList.add('lost');
  };
}
connect();
