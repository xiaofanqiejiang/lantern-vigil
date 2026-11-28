import type { Ledger, VigilSnapshot } from '../shared/types.ts';
import { formatDuration, formatDurationEn } from './util.ts';

const BLOCKERS_SHOWN = 3;
const PROJECTS_SHOWN = 5;

function row(main: string, side: string): HTMLLIElement {
  const li = document.createElement('li');
  const a = document.createElement('span');
  a.textContent = main;
  const b = document.createElement('em');
  b.textContent = side;
  li.append(a, b);
  return li;
}

function none(): HTMLLIElement {
  const li = document.createElement('li');
  li.className = 'none';
  li.textContent = '无 · None';
  return li;
}

/** The snapshot's ledger with waits still in progress counted up to `now` instead of `serverTime`. */
export function liveLedger(snap: VigilSnapshot, now: number): Ledger {
  const dt = Math.max(0, now - snap.serverTime);
  const extra = new Map<string, number>();
  let longest = snap.ledger.longestWaitMs;
  let waitMs = snap.ledger.waitMs;
  for (const l of snap.lanterns) {
    if (l.waitingSince === undefined) continue;
    waitMs += dt;
    longest = Math.max(longest, now - l.waitingSince);
    extra.set(l.project, (extra.get(l.project) ?? 0) + dt);
  }
  const projects = snap.ledger.projects
    .map((p) => ({ ...p, waitMs: p.waitMs + (extra.get(p.label) ?? 0) }))
    .sort((a, b) => b.waitMs - a.waitMs || b.summons - a.summons);
  return { ...snap.ledger, waitMs, longestWaitMs: longest, projects };
}

/** The 招魂幡 banner: the night's tally, unrolled from the beam. */
export class Tally {
  private readonly el: HTMLElement;
  private readonly q = <T extends Element>(sel: string) => this.el.querySelector(sel) as T;

  constructor(el: HTMLElement) {
    this.el = el;
    this.q<HTMLButtonElement>('.l-close').addEventListener('click', () => this.close());
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    if (this.open) this.close();
    else this.show();
  }

  show(): void {
    this.el.hidden = false;
    // Restart the unroll animation every time it opens.
    this.el.classList.remove('unrolled');
    void this.el.offsetWidth;
    this.el.classList.add('unrolled');
  }

  close(): void {
    this.el.hidden = true;
    this.el.classList.remove('unrolled');
  }

  render(ledger: Ledger): void {
    const since = new Date(ledger.since).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    this.q('.l-since').textContent = `自 ${since} 守夜至今 · Keeping vigil since ${since}`;
    this.q('.l-sessions').textContent = String(ledger.sessions);
    this.q('.l-summons').textContent = String(ledger.summons);
    this.q('.l-wait').textContent = formatDuration(ledger.waitMs);
    this.q('.l-wait').setAttribute('title', formatDurationEn(ledger.waitMs));
    this.q('.l-longest').textContent = formatDuration(ledger.longestWaitMs);
    this.q('.l-longest').setAttribute('title', formatDurationEn(ledger.longestWaitMs));

    const blockers = ledger.blockers.slice(0, BLOCKERS_SHOWN).map((b) => row(b.tool, `× ${b.count}`));
    this.q('.l-blockers').replaceChildren(...(blockers.length ? blockers : [none()]));

    const projects = ledger.projects
      .slice(0, PROJECTS_SHOWN)
      .map((p) => row(p.label, `招 ${p.summons} · 候 ${formatDuration(p.waitMs)} · ${formatDurationEn(p.waitMs)}`));
    this.q('.l-projects').replaceChildren(...(projects.length ? projects : [none()]));
  }
}
