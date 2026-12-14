// Glue between the round server, the Redux store and the Pixi scene.
// Server messages are queued so a presentation step never starts before the last one ends.
import { type BetKey, CHIP_VALUES, type ChipValue } from '../engine/rules';
import type { ClientMessage, HistoryEntry, ServerMessage } from '../engine/protocol';
import { type Transport, createTransport } from '../net/transport';
import { actions, store } from '../state/store';
import { sfx } from './audio';
import { celebrates } from './winTier';
import type { GameScene } from '../scene/GameScene';

/** Below this, a spin would be a blur: the ball just lands. */
const MIN_SPIN_MS = 1200;

/** See the file header. */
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
  /** The newest round the server has opened, as messages arrive (the queue may lag behind it). */
  private latestRound = 0;

  /**
   * A step belongs to the past when its round is older than the newest one, or when nobody can see
   * it (a hidden tab). Such steps update the store and the table at once, with no animation, so a
   * tab that comes back joins the current round instead of replaying every round it missed.
   */
  private missed(roundId: number) {
    return document.hidden || roundId < this.latestRound;
  }

  /** Connect a built scene: show the current bets and keep bets, quality and sound in step with the store from now on. */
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

  /** Open the transport and start the countdown timer. `?bet=6` asks for a six-second betting window. */
  start() {
    const params = new URLSearchParams(location.search);
    const betSec = Number(params.get('bet'));
    const hello: ClientMessage = betSec >= 3 && betSec <= 30 ? { type: 'HELLO', betMs: betSec * 1000 } : { type: 'HELLO' };
    this.transport = createTransport(
      {
        onMessage: (m) => this.onMessage(m),
        onStatus: (status) => store.dispatch(actions.connection({ status, transport: this.transport?.kind ?? null })),
      },
      hello,
    );
    store.dispatch(actions.connection({ status: 'online', transport: this.transport.kind }));
    this.tickTimer = setInterval(() => this.tick(), 100);
  }

  /** Close the transport and release timers and subscriptions. */
  stop() {
    this.transport?.close();
    this.unsubscribe?.();
    if (this.tickTimer) clearInterval(this.tickTimer);
  }

  // ---------- player actions ----------

  /** The player tapped a spot: place the selected chip if the store accepts it, with its sound and flight. */
  placeChip(key: BetKey) {
    const before = store.getState().game.bets[key] ?? 0;
    store.dispatch(actions.placeChip({ key }));
    const after = store.getState().game.bets[key] ?? 0;
    if (after > before) {
      sfx.play('chip');
      this.scene?.flyChip(key, store.getState().game.selectedChip);
    }
  }

  /** Take back the last chip. */
  undo() {
    store.dispatch(actions.undo());
    sfx.play('undo');
  }
  /** Remove every chip from the table. */
  clear() {
    store.dispatch(actions.clear());
    sfx.play('sweep');
  }
  /** Place the last round's bets again. */
  repeat() {
    store.dispatch(actions.repeat());
    sfx.play('stack');
  }
  /** Double every spot, where its limit and the balance allow. */
  double() {
    store.dispatch(actions.double());
    sfx.play('stack');
  }
  /** Choose the chip that the next tap places (a denomination in cents). */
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
        this.latestRound = Math.max(this.latestRound, m.roundId);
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
          if (!this.missed(m.roundId)) sfx.play('close');
        });
        return;
      case 'STRIKES':
        this.enqueue(async () => {
          store.dispatch(actions.strikesShown(m.strikes));
          const reveal = (shown: number) => store.dispatch(actions.strikeRevealed(shown));
          if (this.missed(m.roundId)) this.scene?.showStrikesNow(m.strikes, reveal);
          else await this.scene?.playStrikes(m.strikes, reveal);
        });
        return;
      case 'SPIN': {
        // The ball lands when the server says, counted from arrival, however late the queue gets to it.
        const landsAt = Date.now() + m.spinMs;
        this.enqueue(async () => {
          store.dispatch(actions.spinning());
          const left = landsAt - Date.now();
          if (this.missed(m.roundId) || left < MIN_SPIN_MS) this.scene?.landNow(m.number);
          else await this.scene?.spin(m.number, left);
          store.dispatch(actions.resultShown(m.number));
        });
        return;
      }
      case 'SETTLE': {
        this.enqueue(() => {
          const g = store.getState().game;
          const mult = g.strikes.find((s) => s.number === m.number)?.mult;
          const entry: HistoryEntry = { roundId: m.roundId, number: m.number };
          if (mult !== undefined) entry.mult = mult;
          store.dispatch(
            actions.settled({
              balance: m.balance,
              payout: m.payout,
              stake: m.stake,
              wins: m.wins,
              entry,
            }),
          );
          const winning = new Set(m.wins.map((w) => w.key));
          // A return at or below the stake gets no banner and no fanfare (see winTier.ts).
          const celebrate = celebrates(m.payout, m.stake) ? m.payout : 0;
          // Not awaited: a long count-up must never eat into the next betting window.
          void this.scene?.payout(celebrate, m.stake, winning, m.number, this.missed(m.roundId));
        });
        return;
      }
    }
  }
}

/** The game's single controller. `App.tsx` attaches the scene and starts it. */
export const controller = new GameController();
