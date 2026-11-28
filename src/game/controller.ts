// Glue between the round server, the Redux store and the Pixi scene.
// Server messages are queued so a presentation step never starts before the last one ends.
import { type BetKey, CHIP_VALUES, type ChipValue } from '../engine/rules';
import type { ServerMessage } from '../engine/protocol';
import { type Transport, createTransport } from '../net/transport';
import { actions, store } from '../state/store';
import { sfx } from './audio';
import { celebrates } from './winTier';
import type { GameScene } from '../scene/GameScene';

export class GameController {
  private transport: Transport | null = null;
  private scene: GameScene | null = null;
  private queue: Promise<void> = Promise.resolve();
  private clockOffset = 0; // client minus server
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastSentKey = '';
  private unsubscribe: (() => void) | null = null;
  private lastTick = -1;

  attach(scene: GameScene) {
    this.scene = scene;
    let prevBets = store.getState().game.bets;
    let prevQuality = store.getState().game.quality;
    let prevSound = store.getState().game.sound;
    sfx.enabled = prevSound;
    scene.setBets(prevBets);
    this.unsubscribe = store.subscribe(() => {
      const g = store.getState().game;
      if (g.bets !== prevBets) {
        prevBets = g.bets;
        scene.setBets(g.bets);
        if (g.phase === 'betting') this.scheduleSend();
      }
      if (g.quality !== prevQuality) {
        prevQuality = g.quality;
        scene.applyQuality(g.quality);
      }
      if (g.sound !== prevSound) {
        prevSound = g.sound;
        sfx.enabled = g.sound;
      }
    });
  }

  start() {
    const params = new URLSearchParams(location.search);
    const betSec = Number(params.get('bet'));
    const betMs = betSec >= 3 && betSec <= 30 ? betSec * 1000 : undefined;
    this.transport = createTransport(
      {
        onMessage: (m) => this.onMessage(m),
        onStatus: (status) => store.dispatch(actions.connection({ status, transport: this.transport?.kind })),
      },
      { type: 'HELLO', betMs },
    );
    store.dispatch(actions.connection({ status: 'online', transport: this.transport.kind }));
    this.tickTimer = setInterval(() => this.tick(), 100);
  }

  stop() {
    this.transport?.close();
    this.unsubscribe?.();
    if (this.tickTimer) clearInterval(this.tickTimer);
  }

  // ---------- player actions ----------

  placeChip(key: BetKey) {
    const before = store.getState().game.bets[key] ?? 0;
    store.dispatch(actions.placeChip({ key }));
    const after = store.getState().game.bets[key] ?? 0;
    if (after > before) {
      sfx.play('chip');
      this.scene?.flyChip(key, store.getState().game.selectedChip);
    }
  }

  undo() {
    store.dispatch(actions.undo());
    sfx.play('undo');
  }
  clear() {
    store.dispatch(actions.clear());
    sfx.play('sweep');
  }
  repeat() {
    store.dispatch(actions.repeat());
    sfx.play('stack');
  }
  double() {
    store.dispatch(actions.double());
    sfx.play('stack');
  }
  selectChip(v: ChipValue) {
    if (CHIP_VALUES.includes(v)) store.dispatch(actions.selectChip(v));
  }

  // ---------- server ----------

  private scheduleSend() {
    if (this.sendTimer) clearTimeout(this.sendTimer);
    this.sendTimer = setTimeout(() => this.sendBets(), 120);
  }

  private sendBets() {
    const g = store.getState().game;
    if (g.phase !== 'betting' || !this.transport) return;
    const key = JSON.stringify(g.bets);
    if (key === this.lastSentKey) return;
    this.lastSentKey = key;
    this.transport.send({ type: 'PLACE_BETS', roundId: g.roundId, bets: g.bets });
  }

  /** Countdown ticks and a last-moment flush before the server closes bets. */
  private tick() {
    const g = store.getState().game;
    if (g.phase !== 'betting') return;
    const left = g.closesAt - Date.now();
    const sec = Math.ceil(left / 1000);
    if (sec <= 5 && sec > 0 && sec !== this.lastTick) {
      this.lastTick = sec;
      sfx.play('tick');
    }
    if (left < 350) {
      if (this.sendTimer) {
        clearTimeout(this.sendTimer);
        this.sendTimer = null;
        this.sendBets();
      }
      this.scene?.setBettingOpen(false);
    }
  }

  private enqueue(step: () => Promise<void> | void) {
    this.queue = this.queue.then(step).catch((err: unknown) => console.error(err));
  }

  private onMessage(m: ServerMessage) {
    switch (m.type) {
      case 'WELCOME':
        this.clockOffset = Date.now() - m.serverTime;
        store.dispatch(actions.welcome({ balance: m.balance, history: m.history }));
        return;
      case 'BETS_ACCEPTED':
        return;
      case 'BETS_REJECTED':
        store.dispatch(actions.betsRejected({ reason: m.reason, balance: m.balance }));
        this.lastSentKey = '';
        return;
      case 'ROUND_OPEN': {
        // Convert to the client clock on arrival, not when the queue gets to it.
        this.clockOffset = Date.now() - m.serverTime;
        const closesAt = m.closesAt + this.clockOffset;
        this.enqueue(() => {
          this.lastSentKey = '';
          this.lastTick = -1;
          store.dispatch(actions.roundOpened({ roundId: m.roundId, closesAt, bettingMs: closesAt - Date.now() }));
          this.scene?.roundOpened();
          this.scene?.setBettingOpen(true);
        });
        return;
      }
      case 'BETS_CLOSED':
        this.enqueue(() => {
          this.scene?.setBettingOpen(false);
          store.dispatch(actions.betsClosed({ balance: m.balance, stake: m.stake }));
          sfx.play('close');
        });
        return;
      case 'STRIKES':
        this.enqueue(async () => {
          store.dispatch(actions.strikesShown(m.strikes));
          await this.scene?.playStrikes(m.strikes, (shown) => store.dispatch(actions.strikeRevealed(shown)));
        });
        return;
      case 'SPIN':
        this.enqueue(async () => {
          store.dispatch(actions.spinning());
          await this.scene?.spin(m.number, m.spinMs);
          store.dispatch(actions.resultShown(m.number));
        });
        return;
      case 'SETTLE':
        this.enqueue(() => {
          const g = store.getState().game;
          const mult = g.strikes.find((s) => s.number === m.number)?.mult;
          store.dispatch(
            actions.settled({
              balance: m.balance,
              payout: m.payout,
              stake: m.stake,
              wins: m.wins,
              entry: { roundId: m.roundId, number: m.number, mult },
            }),
          );
          const winning = new Set(m.wins.map((w) => w.key));
          // A return at or below the stake gets no banner and no fanfare (see winTier.ts).
          const celebrate = celebrates(m.payout, m.stake) ? m.payout : 0;
          if (m.payout > 0 && !celebrate) sfx.play('lose');
          // Not awaited: a long count-up must never eat into the next betting window.
          void this.scene?.payout(celebrate, m.stake, winning, m.number);
        });
        return;
    }
  }
}

export const controller = new GameController();
