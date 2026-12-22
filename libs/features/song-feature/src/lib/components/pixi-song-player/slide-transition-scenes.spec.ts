import { SlideTransitionService } from '@lyri-cast/common-browser';
import { TransitionType } from '@lyri-cast/entities';
import { Container, Rectangle } from 'pixi.js';

jest.mock('pixi.js', () => {
  class Container {
    alpha = 1;
    x = 0;
    y = 0;
    rotation = 0;
    visible = true;
    scale = { x: 1, y: 1, set(x: number, y = x) { this.x = x; this.y = y; } };
    addChild = jest.fn();
    removeChild = jest.fn();
    removeChildren = jest.fn();
  }
  class Rectangle { width = 1920; height = 1080; }
  return { Container, Rectangle };
});

const cases: TransitionType[] = ['zoomIn', 'zoomOut', 'rotateIn', 'rotateOut', 'wipeLeft', 'flipHorizontal'];

describe('Transparent song scene transitions', () => {
  it.each(cases)(
    '%s animates the outgoing scene before removing it', async type => {
      let now = 0;
      let callbacks: FrameRequestCallback[] = [];
      const clock = jest.spyOn(performance, 'now').mockImplementation(() => now);
      const raf = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(callback => {
        callbacks.push(callback); return callbacks.length;
      });
      try {
        const oldScene = new Container();
        const newScene = new Container();
        const stage = new Container();
        const done = new SlideTransitionService().executeTransition({
          app: { stage, screen: new Rectangle(0, 0, 1920, 1080) },
          oldScene, newScene,
          transition: { type, duration: 400, easing: 'linear' },
        });
        now = 100;
        const first = callbacks; callbacks = [];
        first.forEach(callback => callback(now));
        expect(oldScene.alpha < 1 || oldScene.scale.x < 1).toBe(true);
        for (let step = 0; step < 5; step++) {
          now += 400;
          const pending = callbacks; callbacks = [];
          pending.forEach(callback => callback(now));
          await Promise.resolve(); await Promise.resolve();
        }
        await done;
        expect(stage.removeChild).toHaveBeenCalledWith(oldScene);
        if (type === 'flipHorizontal') expect(oldScene.visible).toBe(false);
      } finally { clock.mockRestore(); raf.mockRestore(); }
    }
  );
});
