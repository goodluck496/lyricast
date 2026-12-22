import { TestBed } from '@angular/core/testing';
import {
  DEFAULT_CASTING_APPEARANCE,
  SlideTransitionService,
} from '@lyri-cast/common-browser';
import { PixiSongRenderer } from './pixi-song-renderer.service';

jest.mock('pixi.js', () => {
  class Container {
    children: unknown[] = [];
    scale = { set: jest.fn() };
    position = { set: jest.fn() };
    addChild(item: unknown) {
      this.children.push(item);
      return item;
    }
    removeChildren() {
      this.children = [];
    }
    destroy = jest.fn();
  }
  class Text {
    width = 100;
    height = 100;
    anchor = { set: jest.fn() };
    position = { set: jest.fn() };
    style: Record<string, unknown>;
    text: string;
    constructor(options: { text: string; style: Record<string, unknown> }) {
      this.style = options.style;
      this.text = options.text;
    }
  }
  class Application {
    static instances: Application[] = [];
    stage = new Container();
    canvas = document.createElement('canvas');
    screen = { width: 400, height: 250 };
    renderer = { resize: jest.fn() };
    init = jest.fn().mockResolvedValue(undefined);
    render = jest.fn();
    start = jest.fn();
    stop(): void {}
    destroy(): void {}
    constructor() {
      Application.instances.push(this);
    }
  }
  class Rectangle {
    constructor(
      public x: number,
      public y: number,
      public width: number,
      public height: number
    ) {}
  }
  class Graphics extends Container {
    rect = jest.fn().mockReturnThis();
    fill = jest.fn().mockReturnThis();
  }
  return { Application, Container, Text, Rectangle, Graphics };
});

import { Application, Container, Graphics, Text } from 'pixi.js';

describe('Pixi song renderer lifecycle', () => {
  it('stops drawing static slides and coalesces rapid navigation during a transition', async () => {
    const fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: () => Promise.resolve([]) },
    });
    const originalObserver = globalThis.ResizeObserver;
    const disconnected = jest.fn();
    globalThis.ResizeObserver = class implements ResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect = disconnected;
    };
    let finish = () => {};
    const executeTransition = jest.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    TestBed.configureTestingModule({
      providers: [
        PixiSongRenderer,
        { provide: SlideTransitionService, useValue: { executeTransition } },
      ],
    });
    const renderer = TestBed.inject(PixiSongRenderer);
    const children = jest.spyOn(Container.prototype, 'addChild');
    const stop = jest.spyOn(Application.prototype, 'stop');
    const destroy = jest.spyOn(Application.prototype, 'destroy');
    try {
      renderer.request('First', 'Verse', { ...DEFAULT_CASTING_APPEARANCE, songTransition: { type: 'slideLeft', duration: 350, easing: 'easeInOut' } }, 4, 'song');
      await renderer.mount(document.createElement('div'));
      await Promise.resolve();
      await Promise.resolve();
      expect(stop).toHaveBeenCalled();
      renderer.request('Second', 'Chorus', { ...DEFAULT_CASTING_APPEARANCE, songSectionFontSize: 80, songTransition: { type: 'slideLeft', duration: 350, easing: 'easeInOut' } }, 3, 'song', 42, 0);
      await Promise.resolve();
      await Promise.resolve();
      renderer.request('Skipped', 'Verse', DEFAULT_CASTING_APPEARANCE);
      renderer.request('Latest', 'Verse', DEFAULT_CASTING_APPEARANCE);
      expect(executeTransition).toHaveBeenCalledTimes(1);
      const transitionScenes = executeTransition.mock.calls[0][0];
      expect(transitionScenes.oldScene.children).toHaveLength(1);
      expect(transitionScenes.newScene.children).toHaveLength(1);
      const texts = children.mock.calls.map(([child]) => child).filter(child => child instanceof Text);
      expect(texts.find(child => child.text === 'Verse')?.style.fontSize).toBe(64);
      const heading = texts.find(child => child.text === 'Chorus');
      expect(heading?.style.fontSize).toBe(80);
      expect(texts.find(child => child.text === '\u2116 42')?.style.fontSize).toBe(80);
      expect(transitionScenes.newScene.children).not.toContain(heading);
      expect(executeTransition.mock.calls[0][0].transition.type).toBe('slideRight');
      finish();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      expect(executeTransition).toHaveBeenCalledTimes(2);
      expect(executeTransition.mock.calls[1][0].newScene.children[0].text).toBe(
        'Latest'
      );
      finish();
      await Promise.resolve();
      await Promise.resolve();
      expect(renderer.error()).toBe('');
      renderer.destroy();
      expect(disconnected).toHaveBeenCalledTimes(1);
      expect(destroy).toHaveBeenCalledTimes(1);
    } finally {
      children.mockRestore();
      renderer.destroy();
      globalThis.ResizeObserver = originalObserver;
      if (fonts) Object.defineProperty(document, 'fonts', fonts);
    }
  });
});

it('smoothly fills the persistent progress overlay', async () => {
  const fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]) } });
  const observer = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class implements ResizeObserver {
    observe(): void {} unobserve(): void {} disconnect(): void {}
  };
  let now = 0;
  let callbacks: FrameRequestCallback[] = [];
  const clock = jest.spyOn(performance, 'now').mockImplementation(() => now);
  const raf = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(callback => { callbacks.push(callback); return callbacks.length; });
  const children = jest.spyOn(Container.prototype, 'addChild');
  TestBed.configureTestingModule({ providers: [PixiSongRenderer, { provide: SlideTransitionService, useValue: { executeTransition: jest.fn() } }] });
  const renderer = TestBed.inject(PixiSongRenderer);
  try {
    renderer.request('Text', 'Verse', DEFAULT_CASTING_APPEARANCE, 0, 'song', 42, 0.75);
    await renderer.mount(document.createElement('div'));
    await Promise.resolve(); await Promise.resolve();
    const fill = children.mock.calls.map(([child]) => child).filter(child => child instanceof Graphics).pop();
    expect(fill).toBeDefined();
    expect(fill?.scale.x).toBe(0);
    now = 175;
    let pending = callbacks; callbacks = [];
    pending.forEach(callback => callback(now));
    expect(fill?.scale.x).toBeGreaterThan(0);
    expect(fill?.scale.x).toBeLessThan(0.75);
    now = 350;
    pending = callbacks; callbacks = [];
    pending.forEach(callback => callback(now));
    await Promise.resolve(); await Promise.resolve();
    expect(fill?.scale.x).toBe(0.75);
  } finally {
    renderer.destroy(); children.mockRestore(); raf.mockRestore(); clock.mockRestore();
    globalThis.ResizeObserver = observer;
    if (fonts) Object.defineProperty(document, 'fonts', fonts);
  }
});
