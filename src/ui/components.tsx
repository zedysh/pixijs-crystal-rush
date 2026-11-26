// Presentational UI: no store access here, so every piece renders in Storybook from props alone.
import { useEffect, useState } from 'react';
import { CHIP_COLORS, CHIP_VALUES, type ChipValue, colorOf } from '../game/constants';
import type { Phase } from '../game/store';
import type { HistoryEntry } from '../game/protocol';

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatMoney = (v: number) => money.format(v);
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

// ---------- top bar ----------

export interface TopBarProps {
  balance: number;
  roundId: number;
  connection: 'connecting' | 'online' | 'offline';
  transport: 'websocket' | 'worker' | null;
  sound: boolean;
  quality: 'high' | 'low';
  onToggleSound: () => void;
  onToggleQuality: () => void;
}

export function TopBar(p: TopBarProps) {
  const link = p.connection !== 'online' ? (p.connection === 'connecting' ? 'Connecting' : 'Reconnecting')
    : p.transport === 'websocket' ? 'Live server' : 'Local server';
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden />
        <span className="brand-name">Crystal Rush</span>
      </div>
      <div className="meta">
        <span className={`link link-${p.connection}`} title={p.transport === 'websocket' ? 'Connected over WebSocket' : 'Round server running in a Web Worker'}>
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
      </div>
    </header>
  );
}

const SpeakerOn = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" /></svg>
);
const SpeakerOff = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" /><path d="M16.5 9.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
);

// ---------- status ----------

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

export function useSecondsLeft(closesAt: number, active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [active, closesAt]);
  return Math.max(0, Math.ceil((closesAt - now) / 1000));
}

const resultLabel = (n: number) => `${n} ${colorOf(n) === 'green' ? 'zero' : colorOf(n)}`;

export function StatusPill(p: StatusProps) {
  const secs = useSecondsLeft(p.closesAt, p.phase === 'betting');
  const remaining = Math.max(0, p.closesAt - Date.now());
  let text: string;
  switch (p.phase) {
    case 'connecting': text = 'Connecting to the table'; break;
    case 'betting': text = 'Place your bets'; break;
    case 'closed': text = 'Bets closed'; break;
    case 'striking': text = p.strikes === 1 ? 'Crystal strike on 1 number' : `Crystal strike on ${p.strikes} numbers`; break;
    case 'spinning': text = 'Ball in play'; break;
    case 'result': text = p.result !== null ? resultLabel(p.result) : 'Result'; break;
    case 'payout':
      text = p.win && p.win.amount > p.win.stake ? `You won ${formatMoney(p.win.amount)}`
        : p.win && p.win.stake > 0 ? (p.win.amount > 0 ? `Returned ${formatMoney(p.win.amount)}` : 'No win this round')
        : p.result !== null ? resultLabel(p.result) : 'Round over';
      break;
  }
  const urgent = p.phase === 'betting' && secs <= 3;
  return (
    <div className={`status status-${p.phase}${urgent ? ' urgent' : ''}`} role="status" aria-live="polite">
      <span className="status-text">{text}</span>
      {p.phase === 'betting' && <span className="status-secs">{secs}</span>}
      {p.phase === 'betting' && (
        <span className="status-bar" aria-hidden>
          <span key={p.roundId} style={{ animationDuration: `${remaining}ms`, width: `${Math.min(100, (remaining / Math.max(1, p.bettingMs)) * 100)}%` }} />
        </span>
      )}
    </div>
  );
}

// ---------- history ----------

export function History({ entries }: { entries: HistoryEntry[] }) {
  return (
    <aside className="history" aria-label="Recent results">
      <ol>
        {entries.slice(0, 12).map((e, i) => (
          <li key={e.roundId} className={`hist hist-${colorOf(e.number)}${i === 0 ? ' latest' : ''}`}>
            <span className="hist-n">{e.number}</span>
            {e.mult && <span className="hist-x">{e.mult}×</span>}
          </li>
        ))}
      </ol>
    </aside>
  );
}

// ---------- chips and controls ----------

export interface ChipRackProps { selected: ChipValue; onSelect: (v: ChipValue) => void; disabled?: boolean }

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
            className={`chip${selected === v ? ' selected' : ''}`}
            style={{ ['--chip' as string]: hex(c.face), ['--chip-edge' as string]: hex(c.edge), ['--chip-text' as string]: hex(c.text) }}
            onClick={() => onSelect(v)}
          >
            <span>{v < 1 ? '½' : v}</span>
          </button>
        );
      })}
    </div>
  );
}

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

export function BetControls(p: BetControlsProps) {
  const hasBets = p.totalBet > 0;
  return (
    <div className="controls">
      <button className="ctl" onClick={p.onUndo} disabled={p.disabled || !p.canUndo} title="Undo last chip (Z)">Undo</button>
      <button className="ctl" onClick={p.onClear} disabled={p.disabled || !hasBets}>Clear</button>
      {hasBets
        ? <button className="ctl" onClick={p.onDouble} disabled={p.disabled}>Double</button>
        : <button className="ctl" onClick={p.onRepeat} disabled={p.disabled || !p.canRepeat}>Repeat</button>}
      <div className="total" aria-live="polite">
        <span className="total-label">Total bet</span>
        <span className="total-value">{formatMoney(p.totalBet)}</span>
      </div>
    </div>
  );
}

export function Notice({ text, onDismiss }: { text: string | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(onDismiss, 2600);
    return () => clearTimeout(id);
  }, [text, onDismiss]);
  if (!text) return null;
  return <div className="notice" role="alert" onClick={onDismiss}>{text}</div>;
}
