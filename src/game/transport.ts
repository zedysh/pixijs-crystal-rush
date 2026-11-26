// One interface, two carriers: a real WebSocket to the round server, or the same engine in a
// Web Worker for the static demo. The game code never knows which one it is talking to.
import type { ClientMessage, ServerMessage } from './protocol';

export interface Transport {
  readonly kind: 'websocket' | 'worker';
  send(msg: ClientMessage): void;
  close(): void;
}

type Handlers = {
  onMessage: (msg: ServerMessage) => void;
  onStatus: (status: 'connecting' | 'online' | 'offline') => void;
};

class WorkerTransport implements Transport {
  readonly kind = 'worker' as const;
  private worker: Worker;
  constructor(h: Handlers) {
    this.worker = new Worker(new URL('../server/worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<string>) => h.onMessage(JSON.parse(e.data));
    h.onStatus('online');
  }
  send(msg: ClientMessage) { this.worker.postMessage(JSON.stringify(msg)); }
  close() { this.worker.terminate(); }
}

class SocketTransport implements Transport {
  readonly kind = 'websocket' as const;
  private socket!: WebSocket;
  private queue: string[] = [];
  private closed = false;
  private retry = 0;
  constructor(private url: string, private h: Handlers, private hello: ClientMessage) {
    this.open();
  }
  private open() {
    this.h.onStatus('connecting');
    this.socket = new WebSocket(this.url);
    this.socket.onopen = () => {
      this.retry = 0;
      this.h.onStatus('online');
      this.socket.send(JSON.stringify(this.hello));
      this.queue.splice(0).forEach((m) => this.socket.send(m));
    };
    this.socket.onmessage = (e) => this.h.onMessage(JSON.parse(String(e.data)));
    this.socket.onclose = () => {
      if (this.closed) return;
      this.h.onStatus('offline');
      // Back off and reconnect; the server re-sends WELCOME and the open round.
      const wait = Math.min(8000, 500 * 2 ** this.retry++);
      setTimeout(() => !this.closed && this.open(), wait);
    };
  }
  send(msg: ClientMessage) {
    const raw = JSON.stringify(msg);
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(raw);
    else this.queue.push(raw);
  }
  close() { this.closed = true; this.socket.close(); }
}

/** `?server=ws://host:port` (or VITE_ROUND_SERVER) uses a WebSocket; otherwise the in-browser engine. */
export function createTransport(h: Handlers, hello: ClientMessage): Transport {
  const params = new URLSearchParams(location.search);
  const url = params.get('server') ?? (import.meta.env.VITE_ROUND_SERVER as string | undefined);
  if (url) return new SocketTransport(url, h, hello);
  const t = new WorkerTransport(h);
  t.send(hello);
  return t;
}
