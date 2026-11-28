import type { LanternSnapshot } from '../shared/types.ts';
import type { Box } from './scene.ts';
import { statusLine, trailLine } from './words.ts';
import { formatDuration, formatDurationEn } from './util.ts';

const TRAIL_SHOWN = 8;
const GAP = 14;

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
}

function text(el: Element, value: string | undefined, fallback = '—'): void {
  el.textContent = value && value.length ? value : fallback;
}

/**
 * The 魂签 card beside a lantern: everything the server knows about that session.
 * Every value is set with textContent; hints come from tool input and are never parsed as HTML.
 */
export class Card {
  private readonly el: HTMLElement;
  private readonly q = <T extends Element>(sel: string) => this.el.querySelector(sel) as T;
  private shownId: string | undefined;
  private pinnedId: string | undefined;

  constructor(el: HTMLElement, onClose: () => void) {
    this.el = el;
    this.q<HTMLButtonElement>('.c-close').addEventListener('click', onClose);
  }

  get id(): string | undefined {
    return this.shownId;
  }

  get pinned(): string | undefined {
    return this.pinnedId;
  }

  show(id: string | undefined, pinned: boolean): void {
    this.shownId = id;
    this.pinnedId = pinned ? id : undefined;
    this.el.hidden = id === undefined;
    this.el.classList.toggle('pinned', pinned);
  }

  render(l: LanternSnapshot | undefined, now: number): void {
    if (!l) {
      if (this.shownId) this.show(undefined, false);
      return;
    }
    this.el.dataset.state = l.state;
    text(this.q('.c-label'), l.label);
    const s = statusLine(l);
    text(this.q('.c-status .zh'), s.zh);
    text(this.q('.c-status .en'), s.en + (l.simulated ? ' · simulated' : ''));
    text(this.q('.c-cwd'), l.cwd);
    text(this.q('.c-prompt'), l.prompt);

    const live = l.state === 'working' || l.state === 'calling';
    text(
      this.q('.c-now'),
      live && l.tool ? `${l.tool}${l.toolHint ? ` · ${l.toolHint}` : ''}` : undefined,
    );
    text(this.q('.c-sum'), String(l.summons));
    const wait = l.waitMs + (l.waitingSince ? now - l.waitingSince : 0);
    text(this.q('.c-wait'), `${formatDuration(wait)} · ${formatDurationEn(wait)}${l.waitingSince ? ' (now waiting)' : ''}`);

    const list = this.q<HTMLOListElement>('.c-trail');
    const rows = l.trail.slice(-TRAIL_SHOWN).reverse().map((e) => {
      const li = document.createElement('li');
      li.dataset.kind = e.kind;
      const t = document.createElement('time');
      t.textContent = clock(e.at);
      const w = trailLine(e);
      const what = document.createElement('span');
      what.textContent = `${w.zh} · ${w.en}`;
      li.append(t, what);
      const hint = e.kind === 'tool' || e.kind === 'permission' || e.kind === 'stalled' ? (e.hint ?? e.tool) : e.hint;
      if (hint) {
        const h = document.createElement('em');
        h.textContent = hint;
        li.append(h);
      }
      return li;
    });
    if (rows.length === 0) {
      const li = document.createElement('li');
      li.className = 'none';
      li.textContent = '尚无行迹 · Nothing yet';
      rows.push(li);
    }
    list.replaceChildren(...rows);
  }

  /** Place the card beside the lantern, flipping to the other side near the screen edge. */
  place(box: Box | undefined): void {
    if (!box || this.el.hidden) return;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    let x = box.x1 + GAP;
    if (x + w > innerWidth - 8) x = box.x0 - GAP - w;
    x = Math.max(8, Math.min(x, innerWidth - w - 8));
    const y = Math.max(8, Math.min(box.y0 + 10, innerHeight - h - 80));
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
