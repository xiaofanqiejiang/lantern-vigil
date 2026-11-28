import type {
  CallReason,
  Ledger,
  LanternSnapshot,
  LanternState,
  RelayEvent,
  TrailEntry,
  VigilSnapshot,
} from '../shared/types.ts';

/** A tool call with no PostToolUse after this long is treated as "needs you". */
export const STALL_MS = 30_000;
/** How long an ended lantern stays on screen while it goes out. */
export const ENDED_LINGER_MS = 60_000;
/** Lanterns that hear nothing for this long are dropped (crashed sessions). */
export const SILENT_EXPIRE_MS = 2 * 60 * 60_000;
/** Steps kept per lantern for the hover card. */
export const TRAIL_MAX = 12;

interface Lantern extends LanternSnapshot {
  pendingToolSince?: number;
}

interface ProjectTally {
  sessions: number;
  summons: number;
  waitMs: number;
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
  private readonly projects = new Map<string, ProjectTally>();
  private readonly blockers = new Map<string, number>();
  private readonly since: number;
  private sessions = 0;
  private summons = 0;
  private waitMs = 0;
  private longestWaitMs = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(now = Date.now()) {
    this.since = now;
  }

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
        project: base,
        cwd: ev.cwd ?? '',
        state: 'idle',
        simulated: ev.simulated === true,
        startedAt: now,
        stateSince: now,
        lastEventAt: now,
        summons: 0,
        waitMs: 0,
        trail: [],
      };
      this.lanterns.set(l.id, l);
      this.sessions++;
      this.project(base).sessions++;
    }
    l.lastEventAt = now;
    if (ev.cwd && !l.cwd) {
      const base = labelFromCwd(ev.cwd);
      this.project(l.project).sessions--;
      this.project(base).sessions++;
      l.cwd = ev.cwd;
      l.project = base;
      l.label = this.uniqueLabel(base);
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
        this.record(l, { at: now, kind: 'prompt', hint: ev.prompt_hint });
        this.setState(l, 'working', now);
        break;
      case 'PreToolUse':
        this.settleWait(l, now);
        l.tool = ev.tool_name;
        l.toolHint = ev.tool_hint;
        l.pendingToolSince = now;
        this.record(l, { at: now, kind: 'tool', tool: ev.tool_name, hint: ev.tool_hint });
        this.setState(l, 'working', now);
        break;
      case 'PermissionRequest':
        if (ev.tool_name) l.tool = ev.tool_name;
        if (ev.tool_hint) l.toolHint = ev.tool_hint;
        this.record(l, { at: now, kind: 'permission', tool: l.tool, hint: l.toolHint });
        this.enterWaiting(l, 'calling', now, 'permission');
        break;
      case 'PostToolUse':
        this.settleWait(l, now);
        l.pendingToolSince = undefined;
        this.setState(l, 'working', now);
        break;
      case 'Stop':
        l.pendingToolSince = undefined;
        this.record(l, { at: now, kind: 'done' });
        this.enterWaiting(l, 'done', now);
        break;
      case 'SessionEnd':
        this.settleWait(l, now);
        l.pendingToolSince = undefined;
        this.record(l, { at: now, kind: 'ended' });
        this.setState(l, 'ended', now);
        break;
    }
    this.emit(now);
  }

  tick(now = Date.now()): void {
    let changed = false;
    for (const l of this.lanterns.values()) {
      if (l.state === 'working' && l.pendingToolSince && now - l.pendingToolSince >= STALL_MS) {
        this.record(l, { at: now, kind: 'stalled', tool: l.tool, hint: l.toolHint });
        this.enterWaiting(l, 'calling', now, 'stalled');
        changed = true;
      } else if (l.state === 'ended' && now - l.stateSince >= ENDED_LINGER_MS) {
        this.lanterns.delete(l.id);
        changed = true;
      } else if (l.state !== 'working' && now - l.lastEventAt >= SILENT_EXPIRE_MS) {
        this.settleWait(l, now);
        this.lanterns.delete(l.id);
        changed = true;
      }
    }
    if (changed) this.emit(now);
  }

  snapshot(now = Date.now()): VigilSnapshot {
    const lanterns: LanternSnapshot[] = [...this.lanterns.values()]
      .sort((a, b) => a.startedAt - b.startedAt)
      .map(({ pendingToolSince: _pending, trail, ...rest }) => ({ ...rest, trail: [...trail] }));
    let summons = 0;
    let waitMs = 0;
    let lit = 0;
    for (const l of lanterns) {
      summons += l.summons;
      waitMs += l.waitMs + (l.waitingSince ? now - l.waitingSince : 0);
      if (l.state !== 'ended') lit++;
    }
    return { serverTime: now, lanterns, totals: { lit, summons, waitMs }, ledger: this.ledger(now) };
  }

  /** The tally since start, with waits still in progress counted up to `now`. */
  private ledger(now: number): Ledger {
    let waitMs = this.waitMs;
    let longest = this.longestWaitMs;
    const live = new Map<string, number>();
    for (const l of this.lanterns.values()) {
      if (l.waitingSince === undefined) continue;
      const w = now - l.waitingSince;
      waitMs += w;
      longest = Math.max(longest, w);
      live.set(l.project, (live.get(l.project) ?? 0) + w);
    }
    const projects = [...this.projects.entries()]
      .filter(([, p]) => p.sessions > 0)
      .map(([label, p]) => ({ label, sessions: p.sessions, summons: p.summons, waitMs: p.waitMs + (live.get(label) ?? 0) }))
      .sort((a, b) => b.waitMs - a.waitMs || b.summons - a.summons);
    const blockers = [...this.blockers.entries()]
      .map(([tool, count]) => ({ tool, count }))
      .sort((a, b) => b.count - a.count);
    return { since: this.since, sessions: this.sessions, summons: this.summons, waitMs, longestWaitMs: longest, blockers, projects };
  }

  private project(label: string): ProjectTally {
    let p = this.projects.get(label);
    if (!p) {
      p = { sessions: 0, summons: 0, waitMs: 0 };
      this.projects.set(label, p);
    }
    return p;
  }

  private record(l: Lantern, entry: TrailEntry): void {
    l.trail.push(entry);
    if (l.trail.length > TRAIL_MAX) l.trail.splice(0, l.trail.length - TRAIL_MAX);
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
      this.summons++;
      this.project(l.project).summons++;
    }
    if (state === 'calling' && l.state !== 'calling') {
      const tool = l.tool ?? 'unknown';
      this.blockers.set(tool, (this.blockers.get(tool) ?? 0) + 1);
    }
    this.setState(l, state, now, reason);
  }

  private settleWait(l: Lantern, now: number): void {
    if (l.waitingSince !== undefined) {
      const w = now - l.waitingSince;
      l.waitMs += w;
      this.waitMs += w;
      this.longestWaitMs = Math.max(this.longestWaitMs, w);
      this.project(l.project).waitMs += w;
      l.waitingSince = undefined;
    }
  }

  private emit(now: number): void {
    const snap = this.snapshot(now);
    for (const fn of this.listeners) fn(snap);
  }
}