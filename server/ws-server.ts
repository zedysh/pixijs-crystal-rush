/**
 * WebSocket round server for local development: `npm run server`, then open the game with
 * `?server=ws://localhost:8787`. One shared round loop for everyone at the table, one demo
 * wallet per connection, same JSON protocol as the in-browser worker.
 *
 * Environment: PORT (default 8787), BET_MS (betting window, default 12000).
 */
import { randomUUID } from 'node:crypto';
import { type RawData, WebSocketServer, type WebSocket } from 'ws';
import { parseClientMessage, type ServerMessage } from '../src/engine/protocol';
import { RoundServer } from '../src/engine/server';

const PORT = Number(process.env.PORT ?? 8787);
const server = new RoundServer({ betMs: Number(process.env.BET_MS ?? 12_000) });
const wss = new WebSocketServer({ port: PORT });

/** A frame as text, whichever of ws's buffer shapes it arrived in. */
const textOf = (raw: RawData): string => (Array.isArray(raw) ? Buffer.concat(raw) : Buffer.from(raw as ArrayBuffer)).toString('utf8');

wss.on('connection', (socket: WebSocket) => {
  const id = randomUUID();
  let joined = false;
  const send = (msg: ServerMessage) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
  };

  socket.on('message', (raw) => {
    const msg = parseClientMessage(textOf(raw));
    if (!msg) return; // malformed input is dropped, never trusted
    if (msg.type === 'HELLO') {
      if (!joined) server.connect(id, send);
      joined = true;
      return;
    }
    if (joined) server.handle(id, msg);
  });
  socket.on('close', () => server.disconnect(id));
});

console.log(`Crystal Rush round server on ws://localhost:${PORT}`);
