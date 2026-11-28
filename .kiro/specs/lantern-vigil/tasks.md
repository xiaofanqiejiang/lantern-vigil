# Tasks: Lantern Vigil

## Day 1 — prove the pipe (done 2026-11-25)
- [x] Probe hook: capture real Kiro CLI 3.5.0 hook payloads (R1.1)
- [x] `scripts/relay.mjs`: trim and forward, silent, exit 0, timeouts (R1.1–R1.3)
- [x] Workspace hook file and global install/uninstall script (R1.4)
- [x] `server/state.ts` state machine with summons and wait tracking (R2)
- [x] `server/app.ts` + `server/index.ts`: loopback-only HTTP, SSE, static files (R3)
- [x] Canvas scene: lanterns, five looks, particles, captions, totals (R4.1–R4.6)
- [x] Web Audio bell, bowl, breath, wind; gate and mute (R4.3, R4.4, R4.7)
- [x] Simulator and `/#skip` (R5)
- [x] Verified end to end with a real `kiro-cli chat` session: working → done

## Fixes
- [x] Lanterns missing for sessions started outside `lantern-vigil/`: workspace hooks only cover that folder. Global install now copies the relay to an ASCII path (2026-11-25)
- [x] Several sessions in one folder shared one label: number them 其二, 其三 (2026-11-25)

## Next
- [x] Verify `PermissionRequest` fires when a tool needs approval (verified 2026-11-25)
- [ ] Check whether Kiro Crew agents share one `session_id`; if not, group lanterns by crew
- [x] 招魂幡 tally banner from an in-memory ledger; unrolls when the last lantern goes out, or from the HUD (2026-11-26)
- [ ] Persist the ledger to a local file so it survives restarts
- [x] Flame tongue inside the paper; taller, leaning ghost flame when calling (2026-11-26)
- [ ] Flame polish: heat shimmer, moonlit fog
- [x] Hover a lantern to show prompt, tool and timeline; click to pin (2026-11-26)
- [x] Optional desktop notification when a lantern calls and the page is hidden (2026-11-26)
- [x] Unit tests for `Vigil` transitions: `npm test` (2026-11-26)
- [x] English for durations, working verbs and HUD buttons (2026-11-26)
- [ ] README screenshots, demo video script, Devpost write-up
