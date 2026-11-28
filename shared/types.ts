// Shared between the relay server and the browser scene.

export const HOOK_EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'Stop',
  'SessionEnd',
] as const;

export type HookEventName = (typeof HOOK_EVENTS)[number];

/** What scripts/relay.mjs sends to POST /events (already trimmed, never raw tool output). */
export interface RelayEvent {
  session_id: string;
  hook_event_name: HookEventName;
  cwd?: string;
  tool_name?: string;
  tool_hint?: string;
  prompt_hint?: string;
  simulated?: boolean;
}

/**
 * idle     – session started, nothing asked yet
 * working  – agent is thinking or running tools
 * calling  – agent needs the user (permission prompt, or a tool call stalled)
 * done     – agent finished its turn and waits for the next instruction
 * ended    – session closed; the lantern goes out
 */
export type LanternState = 'idle' | 'working' | 'calling' | 'done' | 'ended';
export type CallReason = 'permission' | 'stalled';

export interface LanternSnapshot {
  id: string;
  label: string;
  /** Folder name without the 其二 suffix; the ledger groups by it. */
  project: string;
  cwd: string;
  state: LanternState;
  reason?: CallReason;
  tool?: string;
  toolHint?: string;
  prompt?: string;
  simulated: boolean;
  startedAt: number;
  stateSince: number;
  lastEventAt: number;
  /** Times this lantern entered `calling` or `done`. */
  summons: number;
  /** Total time spent waiting for the user, finished waits only. */
  waitMs: number;
  /** Set while the lantern is currently waiting for the user. */
  waitingSince?: number;
  /** The last few things this session did, oldest first. */
  trail: TrailEntry[];
}

export type TrailKind = 'prompt' | 'tool' | 'permission' | 'stalled' | 'done' | 'ended';

export interface TrailEntry {
  at: number;
  kind: TrailKind;
  tool?: string;
  hint?: string;
}

/** Running tally since the server started; survives lanterns going out. */
export interface Ledger {
  since: number;
  sessions: number;
  summons: number;
  /** Finished waits only; add `waitingSince` of live lanterns for the current total. */
  waitMs: number;
  longestWaitMs: number;
  /** Tools that made an agent call for you (permission or stall), most first. */
  blockers: { tool: string; count: number }[];
  /** Per folder, most waited first. */
  projects: { label: string; sessions: number; summons: number; waitMs: number }[];
}

export interface VigilSnapshot {
  serverTime: number;
  lanterns: LanternSnapshot[];
  totals: { lit: number; summons: number; waitMs: number };
  ledger: Ledger;
}
