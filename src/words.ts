import type { LanternSnapshot, TrailEntry } from '../shared/types.ts';

/** The character painted on the lantern paper for each state. */
export const GLYPH: Record<LanternSnapshot['state'], string> = {
  idle: '灵',
  working: '守',
  calling: '唤',
  done: '归',
  ended: '',
};

export function statusLine(l: LanternSnapshot): { zh: string; en: string } {
  switch (l.state) {
    case 'idle':
      return { zh: '灵灯初燃', en: 'Lit · waiting for a prompt' };
    case 'working':
      return { zh: `守着 · ${murmur(l.tool)}`, en: `Working · ${murmurEn(l.tool)}` };
    case 'calling':
      return l.reason === 'permission'
        ? { zh: '魂在唤你 · 等你准许', en: 'Calling you · needs permission' }
        : { zh: '魂在唤你 · 久无回音', en: 'Calling you · a tool has stalled' };
    case 'done':
      return { zh: '魂已归位 · 静候吩咐', en: 'Done · awaiting your word' };
    case 'ended':
      return { zh: '灯灭', en: 'Session ended' };
  }
}

type Kind = 'think' | 'run' | 'write' | 'read' | 'roam' | 'split' | 'cast';

function toolKind(tool: string | undefined): Kind {
  if (!tool) return 'think';
  if (/pwsh|bash|shell|command/i.test(tool)) return 'run';
  if (/write|replace|append|delete|rename|format/i.test(tool)) return 'write';
  if (/read|list|grep|search_symbols|file_search|glob|code|lookup/i.test(tool)) return 'read';
  if (/web|fetch|search/i.test(tool)) return 'roam';
  if (/agent|subagent/i.test(tool)) return 'split';
  return 'cast';
}

const MURMUR: Record<Kind, { zh: string; en: string }> = {
  think: { zh: '思量', en: 'thinking' },
  run: { zh: '执行命令', en: 'running a command' },
  write: { zh: '书写', en: 'editing' },
  read: { zh: '翻阅', en: 'reading' },
  roam: { zh: '游历', en: 'browsing' },
  split: { zh: '分魂', en: 'delegating' },
  cast: { zh: '施法', en: 'using a tool' },
};

/** What the spirit is doing, in a few characters. */
export function murmur(tool: string | undefined): string {
  return MURMUR[toolKind(tool)].zh;
}

export function murmurEn(tool: string | undefined): string {
  return MURMUR[toolKind(tool)].en;
}

/** One line of the hover card's timeline. */
export function trailLine(e: TrailEntry): { zh: string; en: string } {
  switch (e.kind) {
    case 'prompt':
      return { zh: '受命', en: 'Prompt' };
    case 'tool':
      return { zh: murmur(e.tool), en: murmurEn(e.tool) };
    case 'permission':
      return { zh: '求准', en: 'Asked permission' };
    case 'stalled':
      return { zh: '久候', en: 'Stalled' };
    case 'done':
      return { zh: '归位', en: 'Turn done' };
    case 'ended':
      return { zh: '灯灭', en: 'Ended' };
  }
}