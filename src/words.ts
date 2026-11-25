import type { LanternSnapshot } from '../shared/types.ts';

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
      return { zh: `守着 · ${murmur(l.tool)}`, en: 'Working' };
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

/** What the spirit is doing, in a few characters. */
export function murmur(tool: string | undefined): string {
  if (!tool) return '思量';
  if (/pwsh|bash|shell|command/i.test(tool)) return '执行命令';
  if (/write|replace|append|delete|rename|format/i.test(tool)) return '书写';
  if (/read|list|grep|search_symbols|file_search|glob|code|lookup/i.test(tool)) return '翻阅';
  if (/web|fetch|search/i.test(tool)) return '游历';
  if (/agent|subagent/i.test(tool)) return '分魂';
  return '施法';
}
