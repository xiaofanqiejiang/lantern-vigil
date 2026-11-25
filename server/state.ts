import type {
  CallReason,
  LanternSnapshot,
  LanternState,
  RelayEvent,
  VigilSnapshot,
} from '../shared/types.ts';

/** A tool call with no PostToolUse after this long is treated as "needs you". */
export const STALL_MS = 30_000;
/** How long an ended lantern stays on screen while it goes out. */
export const ENDED_LINGER_MS = 60_000;
/** Lanterns that hear nothing for this long are dropped (crashed sessions). */
export const SILENT_EXPIRE_MS = 2 * 60 * 60_000;

interface Lantern extends LanternSnapshot {
  pendingToolSince?: number;
}

type Listener = (snapshot: VigilSnapshot) => void;

function labelFromCwd(cwd: string | undefined): string {
  if (!cwd) return 'kiro';
  const parts = cwd.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? 'kiro';
}

export class Vigil {
  private readonly lanterns = new Map<string, Lantern>();
  private readonly listeners = new Set<Listener>();
  private timer: ReturnType<typeof setInterval> | undefined;

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 1000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  apply(ev: RelayEvent, now = Date.now()): void {
    let l = this.lanterns.get(ev.session_id);
    if (!l) {
      if (ev.hook_event_name === 'SessionEnd') return;
      const base = labelFromCwd(ev.cwd);
      l = {
        id: ev.session_id,
        label: this.uniqueLabel(base),
        cwd: ev.cwd ?? '',
        state: 'idle',
        simulated: ev.simulated === true,
        startedAt: now,
        stateSince: now,
        lastEventAt: now,
        summons: 0,
        waitMs: 0,
      };
      this.lanterns.set(l.id, l);
    }
    l.lastEventAt = now;
    if (ev.cwd && !l.cwd) {
      l.cwd = ev.cwd;
      l.label = this.uniqueLabel(labelFromCwd(ev.cwd));
    }

    switch (ev.hook_event_name) {
      case 'SessionStart':
        break;
      case 'UserPromptSubmit':
        this.settleWait(l, now);
        l.prompt = ev.prompt_hint;
        l.tool = undefined;
        l.toolHint = undefined;
        l.pendingToolSince = undefined;
        this.setState(l, 'working', now);
        break;
      case 'PreToolUse':
        this.settleWait(l, now);
        l.tool = ev.tool_name;
        l.toolHint = ev.tool_hint;
        l.pendingToolSince = now;
        this.setState(l, 'working', now);
        break;
      case 'PermissionRequest':
        if (ev.tool_name) l.tool = ev.tool_name;
        if (ev.tool_hint) l.toolHint = ev.tool_hint;
        this.enterWaiting(l, 'calling', now, 'permission');
        break;
      case 'PostToolUse':
        this.settleWait(l, now);
        l.pendingToolSince = undefined;
        this.setState(l, 'working', now);
        break;
      case 'Stop':
        l.pendingToolSince = undefined;
        this.enterWaiting(l, 'done', now);
        break;
      case 'SessionEnd':
        this.settleWait(l, now);
        l.pendingToolSince = undefined;
        this.setState(l, 'ended', now);
        break;
    }
    this.emit(now);
  }

  tick(now = Date.now()): void {
    let changed = false;
    for (const l of this.lanterns.values()) {
      if (l.state === 'working' && l.pendingToolSince && now - l.pendingToolSince >= STALL_MS) {
        this.enterWaiting(l, 'calling', now, 'stalled');
        changed = true;
      } else if (l.state === 'ended' && now - l.stateSince >= ENDED_LINGER_MS) {
        this.lanterns.delete(l.id);
        changed = true;
      } else if (l.state !== 'working' && now - l.lastEventAt >= SILENT_EXPIRE_MS) {
        this.lanterns.delete(l.id);
        changed = true;
      }
    }
    if (changed) this.emit(now);
  }

  snapshot(now = Date.now()): VigilSnapshot {
    const lanterns = [...this.lanterns.values()]
      .sort((a, b) => a.startedAt - b.startedAt)
      .map(({ pendingToolSince: _pending, ...rest }) => ({ ...rest }));
    let summons = 0;
    let waitMs = 0;
    let lit = 0;
    for (const l of lanterns) {
      summons += l.summons;
      waitMs += l.waitMs + (l.waitingSince ? now - l.waitingSince : 0);
      if (l.state !== 'ended') lit++;
    }
    return { serverTime: now, lanterns, totals: { lit, summons, waitMs } };
  }

  /** Several sessions in one folder would share a label; number them 其二, 其三… */
  private uniqueLabel(base: string): string {
    const taken = new Set([...this.lanterns.values()].map((x) => x.label));
    if (!taken.has(base)) return base;
    const numerals = ['二', '三', '四', '五', '六', '七', '八', '九', '十'];
    for (const n of numerals) {
      const candidate = `${base} · 其${n}`;
      if (!taken.has(candidate)) return candidate;
    }
    return `${base} · ${taken.size + 1}`;
  }

  private setState(l: Lantern, state: LanternState, now: number, reason?: CallReason): void {
    if (l.state !== state || l.reason !== reason) {
      l.state = state;
      l.reason = reason;
      l.stateSince = now;
    }
  }

  /** Enter `calling` or `done`. A summon is counted once per wait, even if the reason changes. */
  private enterWaiting(l: Lantern, state: 'calling' | 'done', now: number, reason?: CallReason): void {
    if (l.waitingSince === undefined) {
      l.waitingSince = now;
      l.summons++;
    }
    this.setState(l, state, now, reason);
  }

  private settleWait(l: Lantern, now: number): void {
    if (l.waitingSince !== undefined) {
      l.waitMs += now - l.waitingSince;
      l.waitingSince = undefined;
    }
  }

  private emit(now: number): void {
    const snap = this.snapshot(now);
    for (const fn of this.listeners) fn(snap);
  }
}
