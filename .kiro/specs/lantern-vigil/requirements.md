# Requirements: Lantern Vigil

## R1 Capture Kiro session events
- **R1.1** WHEN a Kiro CLI session fires `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `Stop` or `SessionEnd`, THE relay SHALL forward a trimmed event to the local server.
- **R1.2** THE relay SHALL exit with code 0 and print nothing in every case, including when the server is down.
- **R1.3** THE relay SHALL finish within 2.5 s even if stdin never closes.
- **R1.4** THE project SHALL ship a workspace hook file and a script that installs or removes a global hook file in `~/.kiro/hooks/`.

## R2 Track lantern state
- **R2.1** WHEN an event arrives for an unknown `session_id`, THE server SHALL create a lantern labelled with the last segment of `cwd`.
- **R2.2** WHEN `UserPromptSubmit`, `PreToolUse` or `PostToolUse` arrives, THE lantern SHALL be `working`.
- **R2.3** WHEN `PermissionRequest` arrives, THE lantern SHALL be `calling` with reason `permission`.
- **R2.4** WHEN a tool has had `PreToolUse` but no `PostToolUse` for 30 s, THE lantern SHALL be `calling` with reason `stalled`.
- **R2.5** WHEN `Stop` arrives, THE lantern SHALL be `done`.
- **R2.6** WHEN `SessionEnd` arrives, THE lantern SHALL be `ended` and be removed 60 s later.
- **R2.7** THE server SHALL count one summon per wait (entering `calling` or `done`) and add the wait duration to the lantern's total when the agent resumes.
- **R2.8** IF a lantern that is not `working` receives no event for 2 h, THEN THE server SHALL drop it.

## R3 Local-only, safe server
- **R3.1** THE server SHALL listen on 127.0.0.1 only.
- **R3.2** IF the `Host` header is not loopback, THEN THE server SHALL answer 403.
- **R3.3** IF a POST lacks `x-lantern-vigil: 1`, THEN THE server SHALL answer 405.
- **R3.4** IF a body exceeds 16 KB or fails validation, THEN THE server SHALL answer 400 and change nothing.
- **R3.5** THE static file server SHALL refuse paths outside `dist/`.

## R4 Haunting, readable scene
- **R4.1** THE page SHALL draw one paper lantern per session on a rope, laid out evenly and resized to fit.
- **R4.2** Each state SHALL have a distinct paper colour, flame, sway and painted glyph (see product steering).
- **R4.3** WHILE a lantern is `calling`, THE scene SHALL emit drifting soul wisps, and THE page SHALL ring a bell every 7 s and flash the tab title.
- **R4.4** WHEN a lantern becomes `done`, THE scene SHALL release falling paper money and play a singing bowl.
- **R4.5** Each lantern SHALL show its label, a Chinese status, an English status and, while waiting, the time waited.
- **R4.6** THE page SHALL show totals: lit lanterns, summons, total wait.
- **R4.7** THE page SHALL open with a gate that unlocks audio on click, and SHALL provide a mute toggle.
- **R4.8** Simulated lanterns SHALL be labelled as simulated.

## R5 Demo support
- **R5.1** `npm run simulate` SHALL play three sessions that cover working, calling, done and ended within 40 s.
- **R5.2** `/#skip` SHALL open the scene without the gate for recording.
