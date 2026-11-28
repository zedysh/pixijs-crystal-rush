import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { useState } from 'react';
import { BetControls, ChipRack, History, InfoDialog, LuckyNumbers, Notice, Plate, ResultTile, StatusPill, TopBar } from '../ui/components';
import type { ChipValue } from '../engine/rules';

const meta: Meta = { title: 'Crystal Rush/Chrome' };
export default meta;

export const Chips: StoryObj<typeof ChipRack> = {
  render: function ChipsStory(args) {
    const [v, setV] = useState<ChipValue>(args.selected);
    return (
      <ChipRack
        {...args}
        selected={v}
        onSelect={(x) => {
          setV(x);
          args.onSelect(x);
        }}
      />
    );
  },
  args: { selected: 500, disabled: false, onSelect: fn() },
};

export const Controls: StoryObj<typeof BetControls> = {
  render: (args) => <BetControls {...args} />,
  args: { totalBet: 35, canUndo: true, canRepeat: true, disabled: false, onUndo: fn(), onClear: fn(), onRepeat: fn(), onDouble: fn() },
};

export const ControlsEmpty: StoryObj<typeof BetControls> = {
  ...Controls,
  args: { ...Controls.args, totalBet: 0, canUndo: false },
};

const now = () => Date.now();
export const StatusBetting: StoryObj<typeof StatusPill> = {
  render: (args) => <StatusPill {...args} closesAt={now() + 9000} />,
  args: { phase: 'betting', bettingMs: 12000, roundId: 1042, strikes: 0, result: null, win: null, totalBet: 25, closesAt: 0 },
};
export const StatusStrike: StoryObj<typeof StatusPill> = {
  ...StatusBetting,
  args: { ...StatusBetting.args, phase: 'striking', strikes: 4 },
};
export const StatusResult: StoryObj<typeof StatusPill> = { ...StatusBetting, args: { ...StatusBetting.args, phase: 'result', result: 17 } };
export const StatusWin: StoryObj<typeof StatusPill> = {
  ...StatusBetting,
  args: { ...StatusBetting.args, phase: 'payout', result: 17, win: { amount: 125_000, stake: 2_500 } },
};
export const StatusNoWin: StoryObj<typeof StatusPill> = {
  ...StatusBetting,
  args: { ...StatusBetting.args, phase: 'payout', result: 0, win: { amount: 0, stake: 2_500 } },
};

export const Bar: StoryObj<typeof TopBar> = {
  render: (args) => (
    <div className="sb-frame">
      <TopBar {...args} />
    </div>
  ),
  args: {
    balance: 123_450,
    roundId: 1042,
    connection: 'online',
    transport: 'websocket',
    sound: true,
    quality: 'high',
    onToggleSound: fn(),
    onToggleQuality: fn(),
    onInfo: fn(),
  },
};
export const BarReconnecting: StoryObj<typeof TopBar> = { ...Bar, args: { ...Bar.args, connection: 'offline' } };

export const Results: StoryObj<typeof History> = {
  render: (args) => (
    <div className="sb-frame-tall">
      <History {...args} />
    </div>
  ),
  args: {
    entries: [17, 0, 32, 5, 26, 11, 36, 8, 1, 22, 13, 4].map((n, i) => ({
      roundId: 1042 - i,
      number: n,
      ...(i === 0 && { mult: 250 }),
      ...(i === 4 && { mult: 50 }),
    })),
  },
};

export const LastResult: StoryObj<typeof ResultTile> = {
  render: (args) => (
    <div style={{ position: 'relative', width: 130, height: 120 }}>
      <ResultTile {...args} />
    </div>
  ),
  args: { entry: { roundId: 1042, number: 17, mult: 250 } },
};

export const Struck: StoryObj<typeof LuckyNumbers> = {
  render: (args) => (
    <div style={{ position: 'relative', width: 200, height: 260 }}>
      <LuckyNumbers {...args} />
    </div>
  ),
  args: {
    strikes: [
      { number: 4, mult: 50 },
      { number: 32, mult: 50 },
      { number: 11, mult: 100 },
      { number: 17, mult: 250 },
    ],
    result: 17,
  },
};

export const BalancePlate: StoryObj<typeof Plate> = { render: (args) => <Plate {...args} />, args: { label: 'Balance', value: 1234.5 } };

export const Rules: StoryObj<typeof InfoDialog> = { render: (args) => <InfoDialog {...args} />, args: { open: true, onClose: fn() } };

export const Toast: StoryObj<typeof Notice> = {
  render: (args) => (
    <div style={{ position: 'relative', width: 480, height: 140 }}>
      <Notice {...args} />
    </div>
  ),
  args: { text: 'That spot is at its limit', onDismiss: fn() },
};
