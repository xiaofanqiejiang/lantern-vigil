# Design: Lantern Vigil

## Data flow
```
Kiro CLI session
  └─ hook (.kiro/hooks/lantern-vigil.json or ~/.kiro/hooks/lantern-vigil.json)
       └─ node scripts/relay.mjs        stdin: full hook JSON
            └─ POST /events             body: trimmed RelayEvent
                 └─ Vigil (server/state.ts)  state machine per session_id
                      └─ GET /stream (SSE)   full VigilSnapshot on every change
                           └─ browser: Scene (canvas) + Bells (Web Audio)
```

## Verified hook payloads (Kiro CLI 3.5.0, V3 engine)
Captured with a probe hook on 2026-11-25. Every payload has `session_id`, `hook_event_name`, `cwd`.
- `UserPromptSubmit` adds `prompt`.
- `PreToolUse` adds `tool_name`, `tool_input`.
- `PostToolUse` adds `tool_name`, `tool_input`, `tool_response`.
- `SessionStart`, `Stop` carry only the common fields.
- `PermissionRequest` did not fire in `--no-interactive` runs inside a trusted workspace (nothing needed approval). It **does** fire when a tool needs approval: verified 2026-11-25 from an untrusted folder, where the lantern went to `calling / permission` with `tool_name: execute_pwsh`. The 30 s stall rule (R2.4) stays as a fallback.
- Hooks in `<cwd>/.kiro/hooks/` only apply to sessions whose workspace is that folder. Global hooks in `~/.kiro/hooks/` apply everywhere, and running sessions picked up a newly written global file without a restart.
- The global hook copies the relay to `~/.kiro/lantern-vigil/` so the command path is ASCII (the project path contains Chinese characters).

## State machine (server/state.ts)
```
            UserPromptSubmit / PreToolUse / PostToolUse
   idle ───────────────────────────────────────────────▶ working
                                                          │  ▲
                 PermissionRequest, or tool pending 30 s  │  │ PreToolUse / PostToolUse /
                                                          ▼  │ UserPromptSubmit
                                                        calling
   working / calling ── Stop ──▶ done ── UserPromptSubmit ──▶ working
   any ── SessionEnd ──▶ ended ── 60 s ──▶ removed
```
- `waitingSince` is set on the first entry into `calling` or `done`; `summons` increments only then. Moving from `calling` to `done` (or `stalled` to `permission`) is the same wait.
- Leaving a wait adds `now - waitingSince` to `waitMs`.
- Duplicate events (workspace and global hook both installed) are harmless: every transition is idempotent.

## Server (server/app.ts, server/index.ts)
- One handler serves `/events`, `/stream`, `/api/state`; everything else falls through to Vite (dev, via a plugin in `vite.config.ts`) or the static server (prod).
- Security: loopback bind, `Host` allow-list, custom header on POST (forces a CORS preflight that is never answered), 16 KB body cap, field validation and truncation, `dist/` path containment.

## Scene (src/scene.ts, src/lantern.ts, src/look.ts)
- `Look` holds paper, flame, glow and ink colours plus intensity, flicker and sway. Each state has a target look; the current look eases toward it, so transitions blend instead of snapping.
- Flicker uses seeded 1-D value noise per lantern. `calling` adds gusts and guttering dips.
- Lantern body: two Bézier sides, radial fill from the flame, top/bottom shading, seven bamboo ribs, a painted glyph, wooden caps, a tassel that lags the swing.
- Particles: soul wisps (calling), paper money with a square hole (done), smoke (ended), ambient embers.
- Layout: lanterns hang from a quadratic rope, spaced evenly; size shrinks with count and window height. Captions drop the English and detail lines when columns get narrow.

## Sound (src/audio.ts)
- Bell: two strikes of four inharmonic partials (1, 2.76, 5.4, 8.93).
- Bowl: partials 1, 2.01, 2.93, 4.1 with 4 s decay.
- Breath: band-passed noise sweep. Wind: looped brown noise, low-passed, slow LFO.
