# 守灵台 Lantern Vigil

Every lantern holds a live Kiro agent session. When the agent needs you, its lantern turns into a pale funeral lantern, rings a copper bell and calls your soul back.

Built for **Kiroween 2026 · Costume Contest**.

- **Try the demo in your browser:** https://xiaofanqiejiang.github.io/lantern-vigil/ (scripted sessions running through the real state machine; sound starts when you click *Light the vigil*)
- **Demo video:** https://youtu.be/338wHR2HazU

![A lantern calling for permission](docs/calling.png)

| Soul tag (hover a lantern) | 招魂幡 tally when the night ends |
|---|---|
| ![Soul tag card](docs/soul-tag.png) | ![Tally banner](docs/tally.png) |

| Agent | Lantern |
|---|---|
| Working | Red lantern, warm steady flame · 守 |
| Needs permission, or a tool has stalled 30 s | Pale lantern, cold cyan flame, souls drift out, bell rings every 7 s · 唤 |
| Turn finished | Gold lantern, paper money falls, singing bowl · 归 |
| Session ended | Flame dies into smoke |

The bottom bar counts summons (招魂) and how long agents waited for you (共候).

- **Hover a lantern** to read its 魂签 card: folder, prompt, current tool and the last steps it took. Click to keep the card open; Esc closes it.
- **幡 · Tally** unrolls the 招魂幡 banner: sessions, summons, total and longest wait, the tools that most often made an agent call, and which folder waited longest. It also unrolls by itself when the last lantern goes out. The tally lives in memory and resets when the server restarts.
- **报 · Notify** turns on desktop notifications. When a lantern starts calling while this page is hidden or unfocused, you get a system notice naming the folder and what it needs.

## Run

Requires Node ≥ 22.18 and Kiro CLI 3.4+.

```bash
npm install
npm run dev            # http://127.0.0.1:7788
```

Open the page and click **点灯入守 · Light the vigil** (this unlocks sound).

### Connect Kiro

- **Sessions started in this folder** light lanterns through `.kiro/hooks/lantern-vigil.json`. Sessions started anywhere else (for example the parent folder) do not.
- **Every session on this machine (recommended):** `npm run install-hooks` copies the relay to `~/.kiro/lantern-vigil/relay.mjs` and writes `~/.kiro/hooks/lantern-vigil.json`. Remove both with `npm run uninstall-hooks`. Re-run it after editing `scripts/relay.mjs`.

With Kiro CLI 3.5.0, sessions that were already running picked up the global hook file without a restart. If a lantern does not appear, restart that session.

If you install the global hook and also start Kiro inside this folder, both hook files fire. That is harmless: every state change is idempotent.

### Without Kiro

```bash
npm run simulate             # three scripted sessions, ~40 s
npm run simulate -- --loop
```

Simulated lanterns are labelled *simulated*. Open `/#skip` to skip the opening gate when recording.

Open `/?demo` to play the same scripted night inside the browser, without the relay. Hosted copies (any host that is not loopback, such as GitHub Pages) always run this demo; add `&once` to play it once instead of looping.

### Tests

```bash
npm test                     # node:test, no extra dependencies
```

### Production build

```bash
npm start                    # builds, then serves dist/ and the relay on :7788
```

## How it works

```
Kiro hook ─▶ scripts/relay.mjs ─POST /events─▶ server/state.ts ─SSE /stream─▶ canvas scene + Web Audio
```

- `scripts/relay.mjs` reads the hook JSON, keeps only session id, event, folder, tool name and short hints, and posts them. It prints nothing and always exits 0, so it can never block or change a Kiro tool call.
- `server/state.ts` is the only place that decides a lantern's state.
- The server listens on 127.0.0.1 only, rejects non-loopback `Host` headers, and requires a custom header on POST.
- No runtime dependencies. All sound is synthesised.

## How Kiro was used

- **Hooks** are the product's input: seven V3 triggers feed the lanterns. Payload shapes were captured with a probe hook before any code was written (see `.kiro/specs/lantern-vigil/design.md`).
- **Specs** in `.kiro/specs/lantern-vigil/` define the state machine, security rules and scene requirements.
- **Steering** in `.kiro/steering/` fixes the metaphor table and the technical rules (silent relay, loopback only, erasable TypeScript).
