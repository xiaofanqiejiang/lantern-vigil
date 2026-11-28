import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENDED_LINGER_MS, SILENT_EXPIRE_MS, STALL_MS, TRAIL_MAX, Vigil } from '../server/state.ts';
import type { HookEventName, LanternSnapshot, RelayEvent } from '../shared/types.ts';

const T0 = 1_000_000;

function setup() {
  const vigil = new Vigil(T0);
  const send = (id: string, name: HookEventName, at: number, extra: Partial<RelayEvent> = {}) =>
    vigil.apply({ session_id: id, hook_event_name: name, cwd: 'D:\\work\\alpha', ...extra }, at);
  const get = (id: string, at: number): LanternSnapshot | undefined =>
    vigil.snapshot(at).lanterns.find((l) => l.id === id);
  return { vigil, send, get };
}

test('a new session lights an idle lantern named after its folder', () => {
  const { send, get } = setup();
  send('a', 'SessionStart', T0);
  const l = get('a', T0);
  assert.equal(l?.state, 'idle');
  assert.equal(l?.label, 'alpha');
});

test('prompt and tool calls make the lantern work', () => {
  const { send, get } = setup();
  send('a', 'UserPromptSubmit', T0, { prompt_hint: 'fix it' });
  assert.equal(get('a', T0)?.state, 'working');
  assert.equal(get('a', T0)?.prompt, 'fix it');
  send('a', 'PreToolUse', T0 + 10, { tool_name: 'read_file', tool_hint: 'a.ts' });
  const l = get('a', T0 + 10);
  assert.equal(l?.tool, 'read_file');
  assert.equal(l?.toolHint, 'a.ts');
});

test('PermissionRequest calls you, and the wait is settled when the tool runs', () => {
  const { send, get } = setup();
  send('a', 'PreToolUse', T0, { tool_name: 'execute_pwsh' });
  send('a', 'PermissionRequest', T0 + 100, { tool_name: 'execute_pwsh', tool_hint: 'npm test' });
  let l = get('a', T0 + 100);
  assert.equal(l?.state, 'calling');
  assert.equal(l?.reason, 'permission');
  assert.equal(l?.summons, 1);
  assert.equal(l?.waitingSince, T0 + 100);

  send('a', 'PostToolUse', T0 + 5100);
  l = get('a', T0 + 5100);
  assert.equal(l?.state, 'working');
  assert.equal(l?.waitMs, 5000);
  assert.equal(l?.waitingSince, undefined);
});

test('a tool with no PostToolUse for STALL_MS turns into a stalled call', () => {
  const { vigil, send, get } = setup();
  send('a', 'PreToolUse', T0, { tool_name: 'web_fetch' });
  vigil.tick(T0 + STALL_MS - 1);
  assert.equal(get('a', T0 + STALL_MS - 1)?.state, 'working');
  vigil.tick(T0 + STALL_MS);
  const l = get('a', T0 + STALL_MS);
  assert.equal(l?.state, 'calling');
  assert.equal(l?.reason, 'stalled');
  assert.equal(l?.trail.at(-1)?.kind, 'stalled');
});

test('one wait counts as one summon even if the reason changes', () => {
  const { vigil, send, get } = setup();
  send('a', 'PreToolUse', T0, { tool_name: 'execute_pwsh' });
  vigil.tick(T0 + STALL_MS);
  send('a', 'PermissionRequest', T0 + STALL_MS + 10);
  const l = get('a', T0 + STALL_MS + 10);
  assert.equal(l?.reason, 'permission');
  assert.equal(l?.summons, 1);
  // The blocker is counted once per call too.
  assert.deepEqual(vigil.snapshot(T0 + STALL_MS + 10).ledger.blockers, [{ tool: 'execute_pwsh', count: 1 }]);
});

test('Stop counts a summon, the next prompt settles it', () => {
  const { send, get } = setup();
  send('a', 'UserPromptSubmit', T0);
  send('a', 'Stop', T0 + 1000);
  assert.equal(get('a', T0 + 1000)?.state, 'done');
  send('a', 'UserPromptSubmit', T0 + 4000);
  const l = get('a', T0 + 4000);
  assert.equal(l?.summons, 1);
  assert.equal(l?.waitMs, 3000);
});

test('totals include waits still in progress', () => {
  const { vigil, send } = setup();
  send('a', 'Stop', T0);
  const snap = vigil.snapshot(T0 + 2500);
  assert.equal(snap.totals.waitMs, 2500);
  assert.equal(snap.ledger.waitMs, 2500);
  assert.equal(snap.ledger.longestWaitMs, 2500);
});

test('an ended lantern lingers, then is removed; the ledger keeps its numbers', () => {
  const { vigil, send, get } = setup();
  send('a', 'Stop', T0);
  send('a', 'SessionEnd', T0 + 2000);
  assert.equal(get('a', T0 + 2000)?.state, 'ended');
  vigil.tick(T0 + 2000 + ENDED_LINGER_MS - 1);
  assert.ok(get('a', T0 + 2000 + ENDED_LINGER_MS - 1));
  vigil.tick(T0 + 2000 + ENDED_LINGER_MS);
  const snap = vigil.snapshot(T0 + 2000 + ENDED_LINGER_MS);
  assert.equal(snap.lanterns.length, 0);
  assert.equal(snap.totals.summons, 0);
  assert.equal(snap.ledger.sessions, 1);
  assert.equal(snap.ledger.summons, 1);
  assert.equal(snap.ledger.waitMs, 2000);
  assert.deepEqual(snap.ledger.projects, [{ label: 'alpha', sessions: 1, summons: 1, waitMs: 2000 }]);
});

test('SessionEnd for an unknown session does not light a lantern', () => {
  const { vigil, send } = setup();
  send('ghost', 'SessionEnd', T0);
  assert.equal(vigil.snapshot(T0).lanterns.length, 0);
  assert.equal(vigil.snapshot(T0).ledger.sessions, 0);
});

test('silent lanterns expire and their open wait is settled', () => {
  const { vigil, send } = setup();
  send('a', 'Stop', T0);
  vigil.tick(T0 + SILENT_EXPIRE_MS);
  const snap = vigil.snapshot(T0 + SILENT_EXPIRE_MS);
  assert.equal(snap.lanterns.length, 0);
  assert.equal(snap.ledger.waitMs, SILENT_EXPIRE_MS);
});

test('sessions in one folder are numbered 其二, 其三', () => {
  const { vigil, send } = setup();
  send('a', 'SessionStart', T0);
  send('b', 'SessionStart', T0 + 1);
  send('c', 'SessionStart', T0 + 2);
  const labels = vigil.snapshot(T0 + 2).lanterns.map((l) => l.label);
  assert.deepEqual(labels, ['alpha', 'alpha · 其二', 'alpha · 其三']);
  assert.equal(vigil.snapshot(T0 + 2).ledger.projects[0].sessions, 3);
});

test('a session that learns its folder later moves to that project', () => {
  const { vigil } = setup();
  vigil.apply({ session_id: 'a', hook_event_name: 'SessionStart' }, T0);
  vigil.apply({ session_id: 'a', hook_event_name: 'UserPromptSubmit', cwd: '/home/me/beta' }, T0 + 1);
  const snap = vigil.snapshot(T0 + 1);
  assert.equal(snap.lanterns[0].label, 'beta');
  assert.deepEqual(snap.ledger.projects.map((p) => p.label), ['beta']);
});

test('the trail keeps only the last TRAIL_MAX steps, oldest first', () => {
  const { send, get } = setup();
  for (let i = 0; i < TRAIL_MAX + 5; i++) send('a', 'PreToolUse', T0 + i, { tool_name: `t${i}` });
  const trail = get('a', T0 + TRAIL_MAX + 5)?.trail ?? [];
  assert.equal(trail.length, TRAIL_MAX);
  assert.equal(trail[0].tool, 't5');
  assert.equal(trail.at(-1)?.tool, `t${TRAIL_MAX + 4}`);
});

test('snapshots do not leak internal fields or share the trail array', () => {
  const { vigil, send } = setup();
  send('a', 'PreToolUse', T0, { tool_name: 'x' });
  const l = vigil.snapshot(T0).lanterns[0] as unknown as Record<string, unknown>;
  assert.equal('pendingToolSince' in l, false);
  (l.trail as unknown[]).length = 0;
  assert.equal(vigil.snapshot(T0).lanterns[0].trail.length, 1);
});

test('subscribers hear every applied event', () => {
  const { vigil, send } = setup();
  let heard = 0;
  const off = vigil.subscribe(() => heard++);
  send('a', 'SessionStart', T0);
  send('a', 'UserPromptSubmit', T0 + 1);
  off();
  send('a', 'Stop', T0 + 2);
  assert.equal(heard, 2);
});
