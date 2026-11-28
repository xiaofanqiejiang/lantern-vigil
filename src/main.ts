import './style.css';
import type { LanternSnapshot, VigilSnapshot } from '../shared/types.ts';
import { Scene } from './scene.ts';
import { Bells } from './audio.ts';
import { Card } from './card.ts';
import { Notices } from './notify.ts';
import { Tally, liveLedger } from './tally.ts';
import { formatClock } from './util.ts';
import { Demo, isDemo } from './demo.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const sky = $<HTMLCanvasElement>('#sky');
const scene = new Scene(sky);
const bells = new Bells();
const gate = $<HTMLDivElement>('#gate');
const empty = $<HTMLDivElement>('#empty');
const tLit = $<HTMLElement>('#t-lit');
const tSum = $<HTMLElement>('#t-sum');
const tWait = $<HTMLElement>('#t-wait');
const link = $<HTMLSpanElement>('#link');
const linkText = $<HTMLSpanElement>('#link-text');
const muteBtn = $<HTMLButtonElement>('#mute');
const notifyBtn = $<HTMLButtonElement>('#notify');
const tallyBtn = $<HTMLButtonElement>('#tally');
const card = new Card($<HTMLElement>('#card'), () => focusOn(undefined, false));
const tally = new Tally($<HTMLElement>('#ledger'));
const notices = new Notices();
/** How long after the last lantern goes out the tally unrolls by itself. */
const TALLY_DELAY_MS = 3500;

const BASE_TITLE = '守灵台 · Lantern Vigil';
let latest: VigilSnapshot | undefined;
let offset = 0;
const previous = new Map<string, string>();
let lastLit = 0;
let tallyTimer: ReturnType<typeof setTimeout> | undefined;

/** Button text as "字 <i>English</i>", built without innerHTML. */
function caption(btn: HTMLButtonElement, zh: string, en: string): void {
  const i = document.createElement('i');
  i.textContent = en;
  btn.replaceChildren(`${zh} `, i);
}

scene.start();

// `#skip` hides the opening gate (for screenshots and recording); the first
// click anywhere still unlocks audio.
const demo = isDemo() ? new Demo() : undefined;
const demoLoop = !new URLSearchParams(location.search).has('once');
let demoStarted = false;
function startDemo(): void {
  if (!demo || demoStarted) return;
  demoStarted = true;
  demo.play(demoLoop);
}

if (location.hash === '#skip') {
  gate.style.transition = 'none';
  gate.classList.add('gone');
  addEventListener('pointerdown', () => bells.unlock(), { once: true });
  startDemo();
}

$<HTMLButtonElement>('#light').addEventListener('click', () => {
  bells.unlock();
  bells.breath(true);
  gate.classList.add('gone');
  startDemo();
});

muteBtn.addEventListener('click', () => {
  bells.setMuted(!bells.isMuted);
  caption(muteBtn, '铃', bells.isMuted ? 'Bell off' : 'Bell on');
  muteBtn.setAttribute('aria-pressed', String(bells.isMuted));
});

function renderNotify(): void {
  caption(notifyBtn, '报', notices.enabled ? 'Notify on' : 'Notify off');
  notifyBtn.setAttribute('aria-pressed', String(notices.enabled));
}
if (notices.supported) {
  renderNotify();
  notifyBtn.addEventListener('click', () => void notices.toggle().then(renderNotify));
} else {
  notifyBtn.hidden = true;
}

tallyBtn.addEventListener('click', () => {
  clearTimeout(tallyTimer);
  if (latest) tally.render(liveLedger(latest, Date.now() + offset));
  tally.toggle();
});

// ---- 魂签: hover a lantern to read it, click to keep the card open ----
function findLantern(id: string | undefined): LanternSnapshot | undefined {
  return id ? latest?.lanterns.find((l) => l.id === id) : undefined;
}

function focusOn(id: string | undefined, pin: boolean): void {
  card.show(id, pin);
  scene.setFocus(id);
  card.render(findLantern(id), Date.now() + offset);
  card.place(id ? scene.boxOf(id) : undefined);
}

sky.addEventListener('pointermove', (e) => {
  const id = scene.pick(e.clientX, e.clientY);
  sky.style.cursor = id ? 'pointer' : '';
  if (!card.pinned && id !== card.id) focusOn(id, false);
});
sky.addEventListener('pointerleave', () => {
  sky.style.cursor = '';
  if (!card.pinned) focusOn(undefined, false);
});
sky.addEventListener('click', (e) => {
  const id = scene.pick(e.clientX, e.clientY);
  focusOn(id, id !== undefined && id !== card.pinned);
});
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (tally.open) tally.close();
  else focusOn(undefined, false);
});

// Lanterns sway and slide when others come and go; keep the card beside its lantern.
const follow = () => {
  if (card.id) card.place(scene.boxOf(card.id));
  requestAnimationFrame(follow);
};
requestAnimationFrame(follow);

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
    if (l.state === 'calling' && before !== now) notices.calling(l);
    else if (l.state !== 'calling') notices.settled(l.id);
    previous.set(l.id, now);
  }
  for (const id of previous.keys()) {
    if (seen.has(id)) continue;
    previous.delete(id);
    notices.settled(id);
  }

  empty.classList.toggle('shown', snap.lanterns.length === 0);
  renderTotals();
  card.render(findLantern(card.id), Date.now() + offset);
  if (tally.open) tally.render(liveLedger(snap, Date.now() + offset));

  // When the last lantern goes out, unroll the tally as the night's closing scene.
  const lit = snap.totals.lit;
  if (lit > 0) {
    clearTimeout(tallyTimer);
  } else if (lastLit > 0 && snap.ledger.sessions > 0) {
    tallyTimer = setTimeout(() => {
      if (!latest || latest.totals.lit > 0) return;
      tally.render(liveLedger(latest, Date.now() + offset));
      if (!tally.open) tally.show();
    }, TALLY_DELAY_MS);
  }
  lastLit = lit;
}

function renderTotals(): void {
  if (!latest) return;
  const now = Date.now() + offset;
  let waitMs = 0;
  for (const l of latest.lanterns) waitMs += l.waitMs + (l.waitingSince ? now - l.waitingSince : 0);
  tLit.textContent = String(latest.totals.lit);
  tSum.textContent = String(latest.totals.summons);
  tWait.textContent = formatClock(waitMs);
  card.render(findLantern(card.id), now);
  if (tally.open) tally.render(liveLedger(latest, now));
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
if (demo) {
  linkText.textContent = '演示 · demo';
  link.classList.remove('lost');
  link.title = 'Scripted sessions in your browser. Run it locally with Kiro for live lanterns.';
  $<HTMLElement>('#empty .hint').textContent = '演示中，魂灯即将亮起。Demo: scripted sessions are about to light.';
  demo.subscribe(onSnapshot);
} else {
  connect();
}
