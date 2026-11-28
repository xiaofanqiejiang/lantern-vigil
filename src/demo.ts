// In-browser demo for the hosted page (GitHub Pages), where no local relay exists.
// It runs the same Vigil state machine as the server and feeds it scripted sessions,
// so everything on screen comes from real state transitions. Lanterns are marked simulated.
import type { HookEventName, RelayEvent, VigilSnapshot } from '../shared/types.ts';
import { Vigil } from '../server/state.ts';

type Step = [at: number, session: string, event: HookEventName, extra?: Partial<RelayEvent>];

const FOLDER: Record<string, string> = {
  a: '~/code/faustian-spec',
  b: '~/code/lantern-vigil',
  c: '~/code/notes',
};

/** One night of three sessions, about 80 s; times are seconds from the start. */
const SCRIPT: Step[] = [
  [0, 'a', 'SessionStart'],
  [1.5, 'a', 'UserPromptSubmit', { prompt_hint: 'Add a wax-seal animation to the ledger' }],
  [2.5, 'a', 'PreToolUse', { tool_name: 'read_file', tool_hint: 'ParchmentLedger.tsx' }],
  [4, 'b', 'SessionStart'],
  [5, 'a', 'PostToolUse'],
  [5.2, 'a', 'PreToolUse', { tool_name: 'grep_search', tool_hint: 'Search for seal handlers' }],
  [5.5, 'b', 'UserPromptSubmit', { prompt_hint: 'Write the design doc for the flame shader' }],
  [6.5, 'b', 'PreToolUse', { tool_name: 'read_file', tool_hint: 'scene.ts' }],
  [8, 'c', 'SessionStart'],
  [9, 'c', 'UserPromptSubmit', { prompt_hint: 'Summarise today’s commits' }],
  [9.5, 'a', 'PostToolUse'],
  [9.7, 'a', 'PreToolUse', { tool_name: 'str_replace', tool_hint: 'WaxSealButton.tsx' }],
  [10, 'c', 'PreToolUse', { tool_name: 'execute_pwsh', tool_hint: 'git log --since=yesterday' }],
  [11.5, 'b', 'PostToolUse'],
  [11.7, 'b', 'PreToolUse', { tool_name: 'web_fetch', tool_hint: 'Read canvas compositing docs' }],
  [14, 'c', 'PostToolUse'],
  [15, 'c', 'Stop'],
  [16, 'a', 'PostToolUse'],
  [16.2, 'a', 'PreToolUse', { tool_name: 'fs_write', tool_hint: 'WaxSeal.css' }],
  [19, 'b', 'PostToolUse'],
  [19.2, 'b', 'PreToolUse', { tool_name: 'fs_write', tool_hint: 'design.md' }],
  [22, 'a', 'PostToolUse'],
  [22.2, 'a', 'PreToolUse', { tool_name: 'str_replace', tool_hint: 'ParchmentLedger.tsx' }],
  [27, 'b', 'PostToolUse'],
  [27.2, 'b', 'PreToolUse', { tool_name: 'code', tool_hint: 'Find symbol drawLantern' }],
  [30, 'a', 'PostToolUse'],
  [32, 'a', 'PreToolUse', { tool_name: 'execute_pwsh', tool_hint: 'npm test' }],
  [32.3, 'a', 'PermissionRequest', { tool_name: 'execute_pwsh', tool_hint: 'npm test' }],
  [34, 'b', 'PostToolUse'],
  [34.2, 'b', 'PreToolUse', { tool_name: 'str_replace', tool_hint: 'lantern.ts' }],
  [42, 'b', 'PostToolUse'],
  [42.2, 'b', 'PreToolUse', { tool_name: 'execute_pwsh', tool_hint: 'npm run typecheck' }],
  [46, 'b', 'PostToolUse'],
  [48, 'a', 'PostToolUse'],
  [48.2, 'a', 'PreToolUse', { tool_name: 'fs_write', tool_hint: 'CHANGELOG.md' }],
  [51, 'a', 'PostToolUse'],
  [52, 'a', 'Stop'],
  [54, 'b', 'Stop'],
  [60, 'c', 'SessionEnd'],
  [66, 'a', 'SessionEnd'],
  [72, 'b', 'SessionEnd'],
];
const LENGTH_S = 72;
const PAUSE_S = 18;

export class Demo {
  readonly vigil = new Vigil();
  private run = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];

  subscribe(fn: (snap: VigilSnapshot) => void): void {
    this.vigil.subscribe(fn);
    fn(this.vigil.snapshot());
  }

  /** Plays the night once, or forever with a pause between runs. */
  play(loop: boolean): void {
    this.vigil.start();
    const run = ++this.run;
    for (const [at, s, event, extra] of SCRIPT) {
      this.timers.push(
        setTimeout(() => {
          this.vigil.apply({
            session_id: `demo-${run}-${s}`,
            hook_event_name: event,
            cwd: FOLDER[s],
            simulated: true,
            ...extra,
          });
        }, at * 1000),
      );
    }
    if (loop) this.timers.push(setTimeout(() => this.play(true), (LENGTH_S + PAUSE_S) * 1000));
  }
}

/** Hosted copies (not loopback) have no relay, so they run the demo. `?demo` forces it locally. */
export function isDemo(): boolean {
  return new URLSearchParams(location.search).has('demo') || !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname);
}
