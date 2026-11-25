// Installs (or removes) a global Kiro hook file so every Kiro session on this
// machine lights a lantern, not only sessions started inside this folder.
//
//   npm run install-hooks      -> copies relay.mjs to ~/.kiro/lantern-vigil/ and
//                                 writes ~/.kiro/hooks/lantern-vigil.json
//   npm run uninstall-hooks    -> removes both
//
// The relay is copied because the project path may contain non-ASCII
// characters, which can break the hook command on Windows shells. Re-run
// install-hooks after editing scripts/relay.mjs.
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TRIGGERS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'Stop', 'SessionEnd'];

const source = join(dirname(fileURLToPath(import.meta.url)), 'relay.mjs');
const kiroHome = join(homedir(), '.kiro');
const relayDir = join(kiroHome, 'lantern-vigil');
const relay = join(relayDir, 'relay.mjs');
const target = join(kiroHome, 'hooks', 'lantern-vigil.json');

if (process.argv.includes('--uninstall')) {
  for (const p of [target, relayDir]) {
    if (existsSync(p)) {
      rmSync(p, { recursive: true });
      console.log(`Removed ${p}`);
    }
  }
  process.exit(0);
}

mkdirSync(relayDir, { recursive: true });
copyFileSync(source, relay);

const command = `node "${relay.replace(/\\/g, '/')}"`;
const doc = {
  version: 'v1',
  hooks: TRIGGERS.map((trigger) => ({
    name: `lantern-vigil-${trigger}`,
    trigger,
    action: { type: 'command', command },
    timeout: 5,
  })),
};

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, JSON.stringify(doc, null, 2) + '\n', 'utf8');
console.log(`Copied relay to ${relay}`);
console.log(`Wrote ${target}`);
console.log(`Hook command: ${command}`);
console.log('Running Kiro sessions picked up new hook files in testing (CLI 3.5.0); restart a session if its lantern does not appear.');
console.log('Run `npm run uninstall-hooks` to remove.');
