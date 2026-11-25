// Kiro hook command. Reads the hook JSON from stdin, keeps only the fields the
// lanterns need, and posts them to the local Lantern Vigil server.
//
// It must never get in Kiro's way: it prints nothing (PreToolUse stdout can be
// read as a permission decision), always exits 0 (exit 2 would block the tool),
// and gives up quickly when the server is not running.
const PORT = process.env.LANTERN_PORT || '7788';
const URL = `http://127.0.0.1:${PORT}/events`;

const bail = () => process.exit(0);
setTimeout(bail, 2500).unref();

function clip(v, max) {
  return typeof v === 'string' && v.length > 0 ? v.replace(/\s+/g, ' ').trim().slice(0, max) : undefined;
}

function toolHint(input) {
  if (!input || typeof input !== 'object') return undefined;
  const pick = input.description ?? input.explanation ?? input.command ?? input.path ?? input.query ?? input.url;
  if (typeof pick !== 'string') return undefined;
  // Show only the last path segment, not full local paths.
  const short = pick === input.path ? pick.split(/[\\/]/).filter(Boolean).pop() : pick;
  return clip(short, 60);
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('error', bail);
process.stdin.on('end', async () => {
  try {
    const p = JSON.parse(raw);
    const event = {
      session_id: p.session_id,
      hook_event_name: p.hook_event_name,
      cwd: p.cwd,
      tool_name: clip(p.tool_name, 64),
      tool_hint: toolHint(p.tool_input),
      prompt_hint: clip(p.prompt, 60),
    };
    await fetch(URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-lantern-vigil': '1' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(800),
    });
  } catch {
    // Server down or bad payload: stay silent.
  }
  bail();
});
