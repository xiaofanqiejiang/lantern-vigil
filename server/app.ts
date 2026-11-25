import type { IncomingMessage, ServerResponse } from 'node:http';
import { HOOK_EVENTS, type HookEventName, type RelayEvent } from '../shared/types.ts';
import type { Vigil } from './state.ts';

const MAX_BODY_BYTES = 16 * 1024;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

type Next = () => void;

function str(v: unknown, max: number): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v.slice(0, max) : undefined;
}

export function parseRelayEvent(input: unknown): RelayEvent | null {
  if (!input || typeof input !== 'object') return null;
  const o = input as Record<string, unknown>;
  const id = o.session_id;
  if (typeof id !== 'string' || id.length === 0 || id.length > 128) return null;
  const name = o.hook_event_name;
  if (typeof name !== 'string' || !(HOOK_EVENTS as readonly string[]).includes(name)) return null;
  return {
    session_id: id,
    hook_event_name: name as HookEventName,
    cwd: str(o.cwd, 512),
    tool_name: str(o.tool_name, 64),
    tool_hint: str(o.tool_hint, 80),
    prompt_hint: str(o.prompt_hint, 80),
    simulated: o.simulated === true,
  };
}

/** Rejects requests whose Host header is not loopback (blocks DNS-rebinding reads). */
function isLocalHost(host: string | undefined): boolean {
  if (!host) return false;
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
  return LOCAL_HOSTS.has(name.toLowerCase());
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body = ''): void {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(body);
}

/**
 * Handles /events, /stream and /api/state. Anything else goes to `next`
 * (Vite in dev, the static file server in production).
 */
export function createVigilHandler(vigil: Vigil) {
  return (req: IncomingMessage, res: ServerResponse, next: Next): void => {
    const path = (req.url ?? '/').split('?')[0];
    if (path !== '/events' && path !== '/stream' && path !== '/api/state') {
      next();
      return;
    }
    if (!isLocalHost(req.headers.host)) {
      send(res, 403, 'loopback only');
      return;
    }

    if (path === '/events') {
      // The custom header forces a CORS preflight in browsers, which we never
      // answer, so a random web page cannot light fake lanterns.
      if (req.method !== 'POST' || req.headers['x-lantern-vigil'] !== '1') {
        send(res, 405);
        return;
      }
      readBody(req)
        .then((body) => {
          const ev = parseRelayEvent(JSON.parse(body));
          if (!ev) {
            send(res, 400, 'invalid event');
            return;
          }
          vigil.apply(ev);
          send(res, 204);
        })
        .catch(() => send(res, 400, 'bad request'));
      return;
    }

    if (req.method !== 'GET') {
      send(res, 405);
      return;
    }

    if (path === '/api/state') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(vigil.snapshot()));
      return;
    }

    // Server-sent events: full snapshot on connect and on every change.
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store',
      connection: 'keep-alive',
    });
    res.write('retry: 2000\n\n');
    const push = (snap: unknown) => res.write(`data: ${JSON.stringify(snap)}\n\n`);
    push(vigil.snapshot());
    const unsubscribe = vigil.subscribe(push);
    const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 15_000);
    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  };
}
