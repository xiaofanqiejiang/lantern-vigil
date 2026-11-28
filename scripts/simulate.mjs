// Plays scripted Kiro sessions against the local server, for UI work and as a
// fallback for the demo video. Events are marked `simulated` so the UI can say so.
//
//   npm run simulate            -> one run (~40 s)
//   npm run simulate -- --loop  -> repeat until Ctrl+C
const PORT = process.env.LANTERN_PORT || '7788';
const URL = `http://127.0.0.1:${PORT}/events`;
const loop = process.argv.includes('--loop');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function send(id, cwd, hook_event_name, extra = {}) {
  const body = { session_id: id, cwd, hook_event_name, simulated: true, ...extra };
  try {
    await fetch(URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lantern-vigil': '1' },
      body: JSON.stringify(body),
    });
  } catch {
    console.error(`Cannot reach ${URL}. Start the vigil first: npm run dev`);
    process.exit(1);
  }
}

function session(cwd) {
  const id = `sim_${cwd}_${Math.random().toString(36).slice(2, 8)}`;
  return (name, extra) => send(id, `D:\\demo\\${cwd}`, name, extra);
}

async function tool(s, tool_name, tool_hint, ms) {
  await s('PreToolUse', { tool_name, tool_hint });
  await sleep(ms);
  await s('PostToolUse', { tool_name, tool_hint });
}

// Session A: works, asks for permission, waits for the user, finishes.
async function seeker() {
  const s = session('faustian-spec');
  await s('SessionStart');
  await sleep(1200);
  await s('UserPromptSubmit', { prompt_hint: 'Add a wax-seal animation to the ledger' });
  await tool(s, 'read_file', 'ParchmentLedger.tsx', 1500);
  await tool(s, 'grep_search', 'Search for seal handlers', 1200);
  await tool(s, 'str_replace', 'WaxSealButton.tsx', 1800);
  await s('PreToolUse', { tool_name: 'execute_pwsh', tool_hint: 'Run the test suite' });
  await s('PermissionRequest', { tool_name: 'execute_pwsh', tool_hint: 'Run the test suite' });
  await sleep(9000); // the user is away; the lantern calls
  await s('PostToolUse', { tool_name: 'execute_pwsh' });
  await tool(s, 'fs_write', 'CHANGELOG.md', 1500);
  await s('Stop');
  await sleep(6000);
  await s('SessionEnd');
}

// Session B: a long, quiet worker.
async function scribe() {
  const s = session('lantern-vigil');
  await sleep(2500);
  await s('SessionStart');
  await s('UserPromptSubmit', { prompt_hint: 'Write the design doc for the flame shader' });
  for (const [name, hint] of [
    ['read_file', 'scene.ts'],
    ['web_fetch', 'Read canvas compositing docs'],
    ['fs_write', 'design.md'],
    ['code', 'Find symbol drawLantern'],
    ['str_replace', 'lantern.ts'],
  ]) {
    await tool(s, name, hint, 3500);
  }
  await s('Stop');
  await sleep(5000);
  await s('SessionEnd');
}

// Session C: finishes fast, then the user closes it.
// Every session ends at the close of the run, so the tally banner unrolls.
async function errand() {
  const s = session('notes');
  await sleep(5000);
  await s('SessionStart');
  await s('UserPromptSubmit', { prompt_hint: 'Summarise today’s commits' });
  await tool(s, 'execute_pwsh', 'git log --since=yesterday', 2500);
  await s('Stop');
  await sleep(14000);
  await s('SessionEnd');
}

do {
  console.log('Simulating three Kiro sessions…');
  await Promise.all([seeker(), scribe(), errand()]);
  console.log('Done.');
  if (loop) await sleep(8000);
} while (loop);
