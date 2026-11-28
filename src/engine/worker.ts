/// <reference lib="webworker" />
/**
 * The round server in a Web Worker, for the static build where no WebSocket server runs.
 * It speaks the same JSON protocol as server/ws-server.ts.
 *
 * Demo only. Here the outcome is decided on the player's own device, which no real-money game
 * may do: in production the client talks to a remote server and this file is not shipped.
 */
import { parseClientMessage } from './protocol';
import { RoundServer } from './server';

declare const self: DedicatedWorkerGlobalScope;

const server = new RoundServer();
const PLAYER = 'local-player';
let connected = false;

self.onmessage = (e: MessageEvent<string>) => {
  const msg = parseClientMessage(e.data);
  if (!msg) return;
  if (msg.type === 'HELLO') {
    if (connected) return;
    connected = true;
    server.connect(PLAYER, (out) => self.postMessage(JSON.stringify(out)), msg.betMs);
    return;
  }
  server.handle(PLAYER, msg);
};
