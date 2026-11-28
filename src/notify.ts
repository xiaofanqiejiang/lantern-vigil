import type { LanternSnapshot } from '../shared/types.ts';

const KEY = 'lantern-vigil:notify';

/**
 * Optional desktop notices for when a lantern starts calling and this page is not in view.
 * Off until the user turns it on; the choice is remembered in localStorage.
 */
export class Notices {
  private on: boolean;
  private readonly open = new Map<string, Notification>();

  constructor() {
    this.on = this.supported && Notification.permission === 'granted' && localStorage.getItem(KEY) === '1';
  }

  get supported(): boolean {
    return typeof Notification !== 'undefined';
  }

  get enabled(): boolean {
    return this.on;
  }

  async toggle(): Promise<boolean> {
    if (!this.supported) return false;
    if (this.on) {
      this.on = false;
    } else {
      const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      this.on = p === 'granted';
    }
    localStorage.setItem(KEY, this.on ? '1' : '0');
    return this.on;
  }

  calling(l: LanternSnapshot): void {
    if (!this.on || Notification.permission !== 'granted') return;
    if (!document.hidden && document.hasFocus()) return;
    const why =
      l.reason === 'permission'
        ? `等你准许 · needs permission${l.toolHint ? `: ${l.toolHint}` : l.tool ? `: ${l.tool}` : ''}`
        : `久无回音 · a tool has stalled${l.tool ? `: ${l.tool}` : ''}`;
    // One notice per lantern: a new call replaces the old one instead of stacking.
    const n = new Notification(`魂在唤你 · ${l.label}`, { body: why, tag: l.id, requireInteraction: true });
    this.open.set(l.id, n);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    n.onclose = () => {
      if (this.open.get(l.id) === n) this.open.delete(l.id);
    };
  }

  /** Clear a lantern's notice once it no longer needs you. */
  settled(id: string): void {
    this.open.get(id)?.close();
    this.open.delete(id);
  }
}
