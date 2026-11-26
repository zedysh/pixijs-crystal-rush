// Real WebSocket round server for local development: `npm run server`, then open the game with
// ?server=ws://localhost:8787. One shared round loop for everyone, one wallet per connection,
// same JSON protocol as the in-browser worker.
import { WebSocketServer, type WebSocket } from 'ws';
import { randomUUID } from 'node:crypto';
import { RoundEngine } from '../src/server/engine';
import type { ClientMessage } from '../src/game/protocol';

const PORT = Number(process.env.PORT ?? 8787);
const engine = new RoundEngine({ betMs: Number(process.env.BET_MS ?? 12000) });
const wss = new WebSocketServer({ port: PORT });

wss.on('connection', (socket: WebSocket) => {
  const id = randomUUID();
  let joined = false;
  const send = (msg: unknown) => socket.readyState === socket.OPEN && socket.send(JSON.stringify(msg));

  socket.on('message', (raw) => {
    let msg: ClientMessage;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!joined && msg.type === 'HELLO') {
      joined = true;
      engine.connect(id, send);
      return;
    }
    if (joined) engine.handle(id, msg);
  });
  socket.on('close', () => engine.disconnect(id));
});

console.log(`Crystal Rush round server on ws://localhost:${PORT}`);
