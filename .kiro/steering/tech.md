# Tech steering

## Stack
- Front end: Vite + TypeScript, vanilla DOM, one Canvas 2D scene. No UI framework.
- Server: Node built-in `http`, run directly as TypeScript (`node server/index.ts`, Node ≥ 22.18 type stripping). No runtime dependencies.
- Sound: Web Audio synthesis only, no audio files.

## Rules
- Server code must use erasable TypeScript only (no enums, no parameter properties). `erasableSyntaxOnly` is on.
- Import local TypeScript files with the `.ts` extension.
- The hook relay (`scripts/relay.mjs`) must never disturb Kiro: print nothing, always exit 0, give up within ~1 s.
- The relay forwards only trimmed fields (`session_id`, event name, cwd, tool name, ≤60-char hints). Never forward `tool_response` or full prompts.
- The server binds 127.0.0.1, rejects non-loopback `Host` headers, requires the `x-lantern-vigil: 1` header on POST, and caps bodies at 16 KB.
- Lantern state logic lives only in `server/state.ts`. The browser renders snapshots; it does not infer state.
- Every visual state change must be visible within one second and readable without sound.

## Commands
- `npm run dev` — Vite dev server with the relay on http://127.0.0.1:7788
- `npm start` — build, then serve `dist/` and the relay on the same port
- `npm run simulate` — play scripted sessions (marked "simulated")
- `npm run typecheck`
