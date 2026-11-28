// Presentational UI: no store access here, so every piece renders in Storybook from props alone.
import { useEffect, useReducer, useRef } from 'react';
import { CHIP_COLORS } from '../scene/theme';
import { CHIP_VALUES, LIMITS, type ChipValue, colorOf } from '../engine/rules';
import { CHIP_STRIP_URL } from '../scene/art';
import type { Phase } from '../state/store';
import { theoreticalRtp } from '../engine/math';
import { formatCents, formatChip } from '../engine/money';
import type { HistoryEntry, Strike } from '../engine/protocol';

/** Cents to display text. Re-exported under the name the components use. */
export const formatMoney = formatCents;
/** 0.9708 → "97.08%". */
const percent = (fraction: number) => `${(fraction * 100).toFixed(2)}%`;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

// ---------- top bar ----------

/** Balance is whole cents. `roundId` 0 means no round has opened yet. */
export interface TopBarProps {
  balance: number;
  roundId: number;
  connection: 'connecting' | 'online' | 'offline';
  transport: 'websocket' | 'worker' | null;
  sound: boolean;
  quality: 'high' | 'low';
  onToggleSound: () => void;
  onToggleQuality: () => void;
  onInfo?: () => void;
}

/** Brand, connection status, balance and the sound, quality and rules buttons. */
export function TopBar(p: TopBarProps) {
  const link =
    p.connection !== 'online'
      ? p.connection === 'connecting'
        ? 'Connecting'
        : 'Reconnecting'
      : p.transport === 'websocket'
        ? 'Live server'
        : 'Local server';
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden />
        <span className="brand-name">Crystal Rush</span>
      </div>
      <div className="meta">
        <span
          className={`link link-${p.connection}`}
          title={p.transport === 'websocket' ? 'Connected over WebSocket' : 'Round server running in a Web Worker'}
        >
          {link}
        </span>
        {p.roundId > 0 && <span className="round">Round {p.roundId}</span>}
      </div>
      <div className="right">
        <div className="balance" aria-live="polite">
          <span className="balance-label">Balance</span>
          <span className="balance-value">{formatMoney(p.balance)}</span>
        </div>
        <button className="icon-btn" onClick={p.onToggleSound} aria-pressed={p.sound} aria-label={p.sound ? 'Mute sound' : 'Turn sound on'}>
          {p.sound ? <SpeakerOn /> : <SpeakerOff />}
        </button>
        <button className="icon-btn text" onClick={p.onToggleQuality} aria-label={`Graphics quality: ${p.quality}. Switch`}>
          {p.quality === 'high' ? 'HD' : 'Lite'}
        </button>
        {p.onInfo && (
          <button className="icon-btn" onClick={p.onInfo} aria-label="Rules and payouts">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="M12 11v6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="12" cy="7.6" r="1.3" fill="currentColor" />
            </svg>
          </button>
        )}
      </div>
    </header>
  );
}

const SpeakerOn = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
    <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </svg>
);
const SpeakerOff = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
    <path d="M16.5 9.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

// ---------- status ----------

/** Everything the status line needs to describe the round: phase, timing, strikes revealed so far and the last result. */
export interface StatusProps {
  phase: Phase;
  closesAt: number;
  bettingMs: number;
  roundId: number;
  strikes: number;
  result: number | null;
  win: { amount: number; stake: number } | null;
  totalBet: number;
}

/** Whole seconds until `closesAt` (client clock, epoch ms), re-rendering five times a second while betting is open. */
export function useSecondsLeft(closesAt: number, active: boolean) {
  // The interval only forces a re-render; the value always comes from the clock, so a new
  // round never shows a stale second.
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [active, closesAt]);
  return Math.max(0, Math.ceil((closesAt - Date.now()) / 1000));
}

const resultLabel = (n: number) => `${n} ${colorOf(n) === 'green' ? 'zero' : colorOf(n)}`;

/**
 * One line that says where the round is: the countdown, "bets closed", the strike count, the result.
 * A return at or below the stake reads "Returned", never "You won".
 */
export function StatusPill(p: StatusProps) {
  const secs = useSecondsLeft(p.closesAt, p.phase === 'betting');
  const remaining = Math.max(0, p.closesAt - Date.now());
  let text: string;
  switch (p.phase) {
    case 'connecting':
      text = 'Connecting to the table';
      break;
    case 'betting':
      text = 'Place your bets';
      break;
    case 'closed':
      text = 'Bets closed';
      break;
    case 'striking':
      text = p.strikes === 1 ? 'Crystal strike on 1 number' : `Crystal strike on ${p.strikes} numbers`;
      break;
    case 'spinning':
      text = 'Ball in play';
      break;
    case 'result':
      text = p.result !== null ? resultLabel(p.result) : 'Result';
      break;
    case 'payout':
      text =
        p.win && p.win.amount > p.win.stake
          ? `You won ${formatMoney(p.win.amount)}`
          : p.win && p.win.stake > 0
            ? p.win.amount > 0
              ? `Returned ${formatMoney(p.win.amount)}`
              : 'No win this round'
            : p.result !== null
              ? resultLabel(p.result)
              : 'Round over';
      break;
  }
  const urgent = p.phase === 'betting' && secs <= 3;
  return (
    <div className={`status status-${p.phase}${urgent ? ' urgent' : ''}`} role="status" aria-live="polite">
      <span className="status-text">{text}</span>
      {p.phase === 'betting' && <span className="status-secs">{secs}</span>}
      {p.phase === 'betting' && (
        <span className="status-bar" aria-hidden>
          <span
            key={p.roundId}
            style={{ animationDuration: `${remaining}ms`, width: `${Math.min(100, (remaining / Math.max(1, p.bettingMs)) * 100)}%` }}
          />
        </span>
      )}
    </div>
  );
}

// ---------- results ----------

/** The last number, large, the way a table's display shows it. */
export function ResultTile({ entry }: { entry: HistoryEntry | undefined }) {
  if (!entry) return null;
  const c = colorOf(entry.number);
  return (
    <div className={`result-tile hist-${c}`} key={entry.roundId} aria-label={`Last result ${entry.number}`}>
      <span className="result-n">{entry.number}</span>
      <span className="result-c">
        {entry.number === 0 ? 'Zero' : c === 'red' ? 'Red' : 'Black'}
        {entry.mult ? ` ${entry.mult}×` : ''}
      </span>
    </div>
  );
}

/** This round's struck numbers, highest multiplier first, with the winner picked out. */
export function LuckyNumbers({ strikes, result }: { strikes: Strike[]; result: number | null }) {
  if (strikes.length === 0) return null;
  // The server sends strikes lowest first, so the list builds toward the biggest multiplier.
  const sorted = [...strikes].reverse();
  return (
    <aside className="lucky" aria-label="Struck numbers this round">
      <h2>Struck this round</h2>
      <ul>
        {sorted.map((s) => (
          <li key={s.number} className={result === s.number ? 'hit' : ''}>
            <span className={`lucky-n hist-${colorOf(s.number)}`}>{s.number}</span>
            <span className="lucky-x">{s.mult}×</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Rules and payouts in a native dialog: focus trap, Escape and backdrop come for free. */
export function InfoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="info"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="info-body">
        <h2>How Crystal Rush pays</h2>
        <p>
          Before each spin the crystal strikes between 1 and 10 numbers and charges each with a multiplier from 50× to 500×. A straight-up
          bet on a struck number that wins pays that multiplier.
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">Bet</th>
              <th scope="col">Covers</th>
              <th scope="col">Pays</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Straight up, struck</td>
              <td>1 number</td>
              <td>50–500 to 1</td>
            </tr>
            <tr>
              <td>Straight up</td>
              <td>1 number</td>
              <td>29 to 1</td>
            </tr>
            <tr>
              <td>Dozen or column</td>
              <td>12 numbers</td>
              <td>2 to 1</td>
            </tr>
            <tr>
              <td>Red, black, odd, even, 1–18, 19–36</td>
              <td>18 numbers</td>
              <td>1 to 1</td>
            </tr>
          </tbody>
        </table>
        <p className="info-small">
          Return to player: {percent(theoreticalRtp('red'))} on outside bets, {percent(theoreticalRtp('n:0'))} on a single number.
        </p>
        <p className="info-small">
          Limits: {formatCents(LIMITS.minBet)} minimum, {formatCents(LIMITS.maxStraight)} on a number, {formatCents(LIMITS.maxOutside)} on
          an outside bet, {formatCents(LIMITS.maxTotal)} a round. Keys 1–5 pick a chip, Z undoes. Tap the win panel to skip the count.
        </p>
        <p className="info-small">This is a portfolio demo that plays with credits. The maths is illustrative and not certified.</p>
        <button className="key info-close" onClick={onClose}>
          <span>Close</span>
        </button>
      </div>
    </dialog>
  );
}

/** History board: reds on the left, blacks on the right, zero in the middle. */
export function History({ entries }: { entries: HistoryEntry[] }) {
  return (
    <aside className="history" aria-label="Recent results">
      <ol>
        {entries.slice(0, 10).map((e, i) => (
          <li key={e.roundId} style={{ gridRow: i + 1 }} className={`hist hist-${colorOf(e.number)}${i === 0 ? ' latest' : ''}`}>
            <span className="hist-n">{e.number}</span>
            {e.mult && <span className="hist-x">{e.mult}×</span>}
          </li>
        ))}
      </ol>
    </aside>
  );
}

// ---------- chips and controls ----------

/** `selected` and the values passed to `onSelect` are chip denominations in cents. */
export interface ChipRackProps {
  selected: ChipValue;
  onSelect: (v: ChipValue) => void;
  disabled?: boolean;
}

/** The chip tray. In the classic look each button shows its slice of the same rendered strip the table uses. */
export function ChipRack({ selected, onSelect, disabled }: ChipRackProps) {
  return (
    <div className="chips" role="radiogroup" aria-label="Chip value">
      {CHIP_VALUES.map((v, i) => {
        const c = CHIP_COLORS[v];
        return (
          <button
            key={v}
            role="radio"
            aria-checked={selected === v}
            aria-label={`Chip ${v}`}
            title={`Chip ${v} (key ${i + 1})`}
            disabled={disabled}
            className={`chip${selected === v ? ' selected' : ''}${CHIP_STRIP_URL ? ' chip-rendered' : ''}`}
            style={{
              ['--chip' as string]: hex(c.face),
              ['--chip-edge' as string]: hex(c.edge),
              ['--chip-text' as string]: hex(c.text),
              // the rendered strip holds the chips side by side, in CHIP_VALUES order
              ...(CHIP_STRIP_URL && {
                backgroundImage: `url(${CHIP_STRIP_URL})`,
                backgroundPosition: `${(i / (CHIP_VALUES.length - 1)) * 100}% 0`,
              }),
            }}
            onClick={() => onSelect(v)}
          >
            <span>{formatChip(v)}</span>
          </button>
        );
      })}
    </div>
  );
}

/** `total` is the stake on the table in cents. `canRepeat` is false until a round has been played with a stake. */
export interface BetControlsProps {
  totalBet: number;
  canUndo: boolean;
  canRepeat: boolean;
  disabled: boolean;
  onUndo: () => void;
  onClear: () => void;
  onRepeat: () => void;
  onDouble: () => void;
}

const IconUndo = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
    <path
      d="M9 4L4 9l5 5M4 9h10a5.5 5.5 0 0 1 0 11h-3"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
const IconClear = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
    <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);
const IconRepeat = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
    <path
      d="M19 8a8 8 0 1 0 1 6M19 3v5h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** A labelled money value (balance, total bet), in cents. */
export function Plate({ label, value, className = '' }: { label: string; value: number; className?: string }) {
  return (
    <div className={`plate ${className}`} aria-live="polite">
      <span className="plate-label">{label}</span>
      <span className="plate-value">{formatMoney(value)}</span>
    </div>
  );
}

/** Undo, clear, double and repeat. Repeat takes the place of double while the table is empty. */
export function BetControls(p: BetControlsProps) {
  const hasBets = p.totalBet > 0;
  return (
    <div className="controls">
      <button className="key" onClick={p.onUndo} disabled={p.disabled || !p.canUndo} title="Undo last chip (Z)">
        <IconUndo />
        <span>Undo</span>
      </button>
      <button className="key" onClick={p.onClear} disabled={p.disabled || !hasBets} title="Clear all bets">
        <IconClear />
        <span>Clear</span>
      </button>
      {hasBets ? (
        <button className="key" onClick={p.onDouble} disabled={p.disabled} title="Double every bet">
          <b className="key-x2">×2</b>
          <span>Double</span>
        </button>
      ) : (
        <button className="key" onClick={p.onRepeat} disabled={p.disabled || !p.canRepeat} title="Repeat your last bets">
          <IconRepeat />
          <span>Repeat</span>
        </button>
      )}
      <Plate label="Total bet" value={p.totalBet} className="plate-total" />
    </div>
  );
}

/** A short message from the game (a limit reached, a bet refused). It dismisses itself after a few seconds. */
export function Notice({ text, onDismiss }: { text: string | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(onDismiss, 2600);
    return () => clearTimeout(id);
  }, [text, onDismiss]);
  if (!text) return null;
  return (
    <div className="notice" role="alert" onClick={onDismiss}>
      {text}
    </div>
  );
}
