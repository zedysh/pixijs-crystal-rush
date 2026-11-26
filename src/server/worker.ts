/// <reference lib="webworker" />
// The round engine in a Web Worker, for the static (Vercel) build where no WebSocket server runs.
// It speaks the exact same JSON protocol as server/ws-server.ts.
import { RoundEngine } from './engine';
import type { ClientMessage } from '../game/protocol';

declare const self: DedicatedWorkerGlobalScope;

const engine = new RoundEngine();
const ID = 'local-player';
let connected = false;

self.onmessage = (e: MessageEvent<string>) => {
  const msg = JSON.parse(e.data) as ClientMessage;
  if (!connected && msg.type === 'HELLO') {
    connected = true;
    engine.connect(ID, (out) => self.postMessage(JSON.stringify(out)), msg.betMs);
    return;
  }
  engine.handle(ID, msg);
};
