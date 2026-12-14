import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { CHIP_VALUES } from './engine/rules';
import { controller } from './game/controller';
import { GameScene } from './scene/GameScene';
import { actions, selectGame, store, totalOf, type AppDispatch } from './state/store';
import { sfx } from './game/audio';
import { BetControls, ChipRack, History, InfoDialog, LuckyNumbers, Notice, Plate, ResultTile, StatusPill, TopBar } from './ui/components';
import { DEBUG_TOOLS, SPECTOR, listenForDebugKey } from './debug/flags';
import { READY_MARK } from './debug/loading';
import { DevDebugButton } from './debug/DevDebugButton';

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const g = useSelector(selectGame);
  const dispatch = useDispatch<AppDispatch>();

  useEffect(() => {
    if (!host.current) return;
    const scene = new GameScene(host.current, {
      onSpotTap: (key) => controller.placeChip(key),
      onSlowDevice: () => {
        store.dispatch(actions.setQuality('low'));
        store.dispatch(actions.notify('Switched to Lite graphics for a smoother game'));
      },
    });
    let cancelled = false;
    // A function, not the flag itself: TypeScript narrows a flag across awaits and calls the later checks dead.
    const gone = () => cancelled;
    let detachDebug: (() => void) | undefined;
    // With the tools off, the debug key (`) reloads with ?debug; with them on, it shows and hides them.
    const stopDebugKey = listenForDebugKey();
    // Spector has to wrap getContext before PixiJS asks for one.
    const spectorReady = SPECTOR ? import('./debug/spector').then((m) => m.startSpector()) : Promise.resolve();
    void spectorReady.then(async () => {
      await scene.init(store.getState().game.quality);
      if (gone()) return;
      if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
        (window as unknown as { __crystal: unknown }).__crystal = { scene, store, controller };
      }
      controller.attach(scene);
      controller.start();
      performance.mark(READY_MARK);
      // the HTML splash in index.html has done its job
      const splash = document.getElementById('splash');
      splash?.classList.add('done');
      setTimeout(() => splash?.remove(), 500);
      if (DEBUG_TOOLS) {
        const { attachDebug } = await import('./debug');
        if (gone()) return;
        const debug = attachDebug(scene.app, {
          title: 'Crystal Rush',
          extra: (folder) => {
            const game = { quality: store.getState().game.quality };
            folder
              .add(game, 'quality', ['high', 'low'])
              .name('Quality')
              .onChange((q: 'high' | 'low') => store.dispatch(actions.setQuality(q)));
            // eslint-disable-next-line no-console -- a debug-panel button
            folder.add({ log: () => console.log(store.getState().game) }, 'log').name('Log game state');
          },
        });
        detachDebug = () => debug.destroy();
      }
    });
    const unlock = () => sfx.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      cancelled = true;
      stopDebugKey();
      detachDebug?.();
      controller.stop();
      scene.destroy();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Keyboard: 1–5 pick a chip, Z or Backspace undoes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const i = Number(e.key) - 1;
      if (i >= 0 && i < CHIP_VALUES.length) controller.selectChip(CHIP_VALUES[i]);
      if (e.key === 'z' || e.key === 'Backspace') controller.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const dismiss = useCallback(() => dispatch(actions.dismissNotice()), [dispatch]);
  const [info, setInfo] = useState(false);
  const total = totalOf(g.bets);
  const betting = g.phase === 'betting';
  // During betting the server has not taken the stake yet; show what is left to bet with.
  const shownBalance = betting ? g.balance - total : g.balance;

  return (
    <div className={`app phase-${g.phase}`}>
      <div className="stage" ref={host} />
      {import.meta.env.DEV && <DevDebugButton />}
      <TopBar
        balance={shownBalance}
        roundId={g.roundId}
        connection={g.connection}
        transport={g.transport}
        sound={g.sound}
        quality={g.quality}
        onToggleSound={() => {
          sfx.unlock();
          dispatch(actions.toggleSound());
        }}
        onToggleQuality={() => dispatch(actions.setQuality(g.quality === 'high' ? 'low' : 'high'))}
        onInfo={() => {
          sfx.unlock();
          sfx.play('ui');
          setInfo(true);
        }}
      />
      <div className="status-wrap">
        <StatusPill
          phase={g.phase}
          closesAt={g.closesAt}
          bettingMs={g.bettingMs}
          roundId={g.roundId}
          strikes={g.strikes.length}
          result={g.result}
          win={g.lastWin}
          totalBet={total}
        />
      </div>
      <ResultTile entry={g.history[0]} />
      <LuckyNumbers strikes={g.strikes.slice(0, g.revealed)} result={g.phase === 'result' || g.phase === 'payout' ? g.result : null} />
      <History entries={g.history} />
      <footer className="bottombar">
        <Plate label="Balance" value={shownBalance} className="plate-balance" />
        <ChipRack selected={g.selectedChip} onSelect={(v) => controller.selectChip(v)} disabled={!betting} />
        <BetControls
          totalBet={total}
          canUndo={g.betStack.length > 0}
          canRepeat={totalOf(g.lastRoundBets) > 0}
          disabled={!betting}
          onUndo={() => controller.undo()}
          onClear={() => controller.clear()}
          onRepeat={() => controller.repeat()}
          onDouble={() => controller.double()}
        />
      </footer>
      <Notice text={g.notice} onDismiss={dismiss} />
      <InfoDialog open={info} onClose={() => setInfo(false)} />
      <p className="disclaimer">Portfolio demo. Credits only, no real-money play.</p>
    </div>
  );
}
