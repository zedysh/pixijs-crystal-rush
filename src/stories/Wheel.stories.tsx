// A live PixiJS story: the wheel on its own stage, spinning to any number you pick in Controls.
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef } from 'react';
import { Application } from 'pixi.js';
import { Wheel } from '../scene/Wheel';
import { installBitmapFont, FONT_DISPLAY } from '../scene/textures';
import { loadWheelTextures } from '../scene/art';

interface Args {
  number: number;
  spinMs: number;
  strikes: string;
  size: number;
}

function WheelStage({ number, spinMs, strikes, size }: Args) {
  const host = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<Wheel | null>(null);
  const strikesRef = useRef(strikes);
  strikesRef.current = strikes;
  const applyStrikes = (w: Wheel, value: string) => {
    const list = value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const [n, m] = s.split(':').map(Number);
        return { number: n, mult: m || 50 };
      });
    w.setStrikes(list);
    list.forEach((_, i) => w.revealMarker(i));
  };

  useEffect(() => {
    const app = new Application();
    let wheel: Wheel | null = null;
    const ready = (async () => {
      await app.init({
        width: size,
        height: size,
        antialias: true,
        backgroundAlpha: 0,
        autoDensity: true,
        resolution: Math.min(devicePixelRatio, 2),
      });
      await document.fonts.load(`600 20px "${FONT_DISPLAY}"`);
      installBitmapFont();
      host.current?.appendChild(app.canvas);
      wheel = new Wheel();
      app.stage.addChild(wheel);
      // Fit what is actually drawn, not the design radius: the Blender render of the bowl and rim,
      // and the multiplier labels outside the track, reach past it. The canvas keeps the width
      // from Controls and takes the height the wheel needs.
      const fit = (w: Wheel) => {
        const b = w.getLocalBounds();
        const pad = 10;
        const scale = (size - pad * 2) / b.width;
        const height = Math.ceil(b.height * scale + pad * 2);
        app.renderer.resize(size, height);
        w.scale.set(scale);
        w.position.set(size / 2 - (b.x + b.width / 2) * scale, height / 2 - (b.y + b.height / 2) * scale);
      };
      const live = wheel;
      app.ticker.add(() => live.update());
      wheelRef.current = wheel;
      // the vector wheel is on screen at once; the Blender renders replace it when they arrive
      applyStrikes(wheel, strikesRef.current);
      fit(wheel);
      loadWheelTextures(false)
        .then((tex) => {
          if (!wheel) return;
          wheel.useRenders(tex);
          fit(wheel);
        })
        .catch(() => undefined);
    })();
    return () => {
      void ready.then(() => app.destroy({ removeView: true, releaseGlobalResources: true }, { children: true }));
    };
  }, [size]);

  useEffect(() => {
    if (wheelRef.current) applyStrikes(wheelRef.current, strikes);
  }, [strikes]);

  return (
    <div>
      <div ref={host} style={{ width: size }} />
      <button
        className="ctl"
        style={{ marginTop: 12 }}
        onClick={() => {
          wheelRef.current?.resetBall();
          void wheelRef.current?.spinTo(number, spinMs);
        }}
      >
        Spin to {number}
      </button>
    </div>
  );
}

const meta: Meta<Args> = {
  title: 'Crystal Rush/Wheel (PixiJS)',
  render: (args) => <WheelStage {...args} />,
  argTypes: {
    number: { control: { type: 'range', min: 0, max: 36, step: 1 } },
    spinMs: { control: { type: 'range', min: 1500, max: 8000, step: 100 } },
    size: { control: { type: 'range', min: 240, max: 560, step: 20 } },
  },
};
export default meta;

export const Spin: StoryObj<Args> = { args: { number: 17, spinMs: 5600, strikes: '17:250, 4:50, 32:100', size: 420 } };
