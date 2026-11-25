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
}

export interface VigilSnapshot {
  serverTime: number;
  lanterns: LanternSnapshot[];
  totals: { lit: number; summons: number; waitMs: number };
}
