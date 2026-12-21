import { setupSnowfall } from './snow';
import { SnowfallEngine } from './snow-engine';
import { SnowMotionModel } from './snow-motion';

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

interface MockCanvasContext {
  clearRect: jest.Mock;
  save: jest.Mock;
  restore: jest.Mock;
  translate: jest.Mock;
  rotate: jest.Mock;
  beginPath: jest.Mock;
  arc: jest.Mock;
  fill: jest.Mock;
  moveTo: jest.Mock;
  lineTo: jest.Mock;
  stroke: jest.Mock;
  setTransform: jest.Mock;
  globalAlpha: number;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: string;
  shadowBlur: number;
  shadowColor: string;
}

function createMockContext(): MockCanvasContext {
  return {
    clearRect: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    translate: jest.fn(),
    rotate: jest.fn(),
    beginPath: jest.fn(),
    arc: jest.fn(),
    fill: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    setTransform: jest.fn(),
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    shadowBlur: 0,
    shadowColor: '',
  };
}

describe('SnowfallEngine & setupSnowfall (canvas + rAF)', () => {
  let mockCtx: MockCanvasContext | null;
  let getContextSpy: jest.SpyInstance;
  let rafCallbacks: Map<number, FrameRequestCallback>;
  let nextRafId: number;
  let rafSpy: jest.SpyInstance;
  let cafSpy: jest.SpyInstance;
  let nowMs: number;
  let perfNowSpy: jest.SpyInstance;
  let hiddenValue: boolean;

  function setViewport(width: number, height: number, dpr = 1): void {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: width,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      writable: true,
      value: height,
    });
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      writable: true,
      value: dpr,
    });
  }

  function setDocumentHidden(hidden: boolean): void {
    hiddenValue = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  function flushNextFrame(deltaMs = 16): void {
    const entries = Array.from(rafCallbacks.entries());
    rafCallbacks.clear();
    nowMs += deltaMs;
    for (const [, cb] of entries) {
      cb(nowMs);
    }
  }

  beforeEach(() => {
    mockCtx = createMockContext();
    getContextSpy = jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => mockCtx as unknown as RenderingContext);

    rafCallbacks = new Map();
    nextRafId = 1;
    nowMs = 1000;

    rafSpy = jest
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        const id = nextRafId++;
        rafCallbacks.set(id, cb);
        return id;
      });

    cafSpy = jest
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation((id: number) => {
        rafCallbacks.delete(id);
      });

    perfNowSpy = jest.spyOn(performance, 'now').mockImplementation(() => nowMs);

    hiddenValue = false;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hiddenValue,
    });

    setViewport(1000, 600, 2);
  });

  afterEach(() => {
    SnowfallEngine.setup().destroy();
    document.body.innerHTML = '';
    document.head.innerHTML = '';
    jest.restoreAllMocks();
  });

  it('рендерит геометрические снежинки на прозрачном canvas (DPR <= 2, pointer-events: none) с ctx.translate и ctx.rotate', () => {
    setViewport(800, 500, 3); // DPR 3 должен ограничиться до 2

    const controller = setupSnowfall({
      flakeCount: 20,
      flakeColor: '#ddeeff',
      random: createSeededRandom(11),
    });

    const container = document.getElementById('vkb-snowfall-container');
    expect(container).not.toBeNull();
    const canvas = container?.querySelector('canvas');
    expect(canvas).not.toBeNull();
    expect(container?.querySelectorAll('.snow__flake').length).toBe(0);

    // DPR ограничен 2: 800*2 x 500*2
    expect(canvas?.width).toBe(1600);
    expect(canvas?.height).toBe(1000);
    expect(mockCtx?.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);

    // Стили не должны содержать CSS keyframes и должны иметь pointer-events: none
    const styleEl = document.getElementById('vkb-snowfall-style');
    expect(styleEl?.textContent).toContain('pointer-events: none');
    expect(styleEl?.textContent).not.toContain('snow-fall');
    expect(styleEl?.textContent).not.toContain('snow-sway-rotate');

    flushNextFrame(16);
    expect(mockCtx?.clearRect).toHaveBeenCalledWith(0, 0, 800, 500);
    expect(mockCtx?.translate).toHaveBeenCalled();
    expect(mockCtx?.rotate).toHaveBeenCalled();

    // Угол поворота меняется на следующем кадре
    const firstRotations = mockCtx?.rotate.mock.calls.map((c) => c[0]) ?? [];
    mockCtx?.rotate.mockClear();
    flushNextFrame(32);
    const secondRotations = mockCtx?.rotate.mock.calls.map((c) => c[0]) ?? [];
    expect(secondRotations.length).toBeGreaterThan(0);
    expect(secondRotations[0]).not.toBeCloseTo(firstRotations[0], 6);

    controller.destroy();
  });

  it('защищает старт при viewport 0x0 и выполняет посев на первом ненулевом resize без дублирования rAF', () => {
    setViewport(0, 0, 1);

    const controller = setupSnowfall({
      flakeCount: 15,
      random: createSeededRandom(21),
    });

    expect(controller.isRunning()).toBe(true);
    expect(rafCallbacks.size).toBe(1);

    // При 0x0 снежинки не рисуются
    flushNextFrame(16);
    expect(mockCtx?.translate).not.toHaveBeenCalled();

    // Первый ненулевой resize: должен выполнить посев и не дублировать rAF
    setViewport(1200, 700, 1.5);
    window.dispatchEvent(new Event('resize'));
    expect(rafCallbacks.size).toBe(1);

    flushNextFrame(16);
    expect(mockCtx?.translate).toHaveBeenCalled();

    // Повторный resize не дублирует rAF
    setViewport(1280, 720, 1.5);
    window.dispatchEvent(new Event('resize'));
    expect(rafCallbacks.size).toBe(1);

    controller.destroy();
  });

  it('поддерживает setScale(1.3) для увеличения размера снежинок на кастинге', () => {
    const controller = setupSnowfall({
      flakeCount: 10,
      sizeScale: 1,
      random: createSeededRandom(33),
    });

    flushNextFrame(16);
    const initialRadii = mockCtx?.arc.mock.calls.map((c) => c[2] as number) ?? [];
    expect(initialRadii.length).toBeGreaterThan(0);
    const avgBefore =
      initialRadii.reduce((acc, r) => acc + r, 0) / initialRadii.length;

    mockCtx?.arc.mockClear();
    controller.setScale(1.3);
    flushNextFrame(16);

    const scaledRadii = mockCtx?.arc.mock.calls.map((c) => c[2] as number) ?? [];
    expect(scaledRadii.length).toBeGreaterThan(0);
    const avgAfter =
      scaledRadii.reduce((acc, r) => acc + r, 0) / scaledRadii.length;

    expect(avgAfter).toBeGreaterThan(avgBefore * 1.15);
    controller.destroy();
  });

  it('корректно обрабатывает hide -> show и hide -> stop -> show через visibilitychange', () => {
    const controller = setupSnowfall({
      flakeCount: 12,
      random: createSeededRandom(44),
    });

    expect(controller.isRunning()).toBe(true);
    expect(rafCallbacks.size).toBe(1);

    // hide -> rAF остановлен, но wantRunning остаётся true
    setDocumentHidden(true);
    expect(rafCallbacks.size).toBe(0);
    expect(cafSpy).toHaveBeenCalled();
    expect(controller.isRunning()).toBe(true);

    // show -> rAF возобновляется
    setDocumentHidden(false);
    expect(rafCallbacks.size).toBe(1);

    // hide -> stop -> show: после stop возобновляться не должен
    setDocumentHidden(true);
    expect(rafCallbacks.size).toBe(0);
    controller.stop();
    expect(controller.isRunning()).toBe(false);

    setDocumentHidden(false);
    expect(rafCallbacks.size).toBe(0);
    expect(controller.isRunning()).toBe(false);

    controller.destroy();
  });

  it('обрабатывает pointermove и сбрасывает сегмент курсора на blur', () => {
    const applyCursorSpy = jest.spyOn(
      SnowMotionModel.prototype,
      'applyCursorSegment',
    );

    const controller = setupSnowfall({
      flakeCount: 25,
      random: createSeededRandom(55),
    });

    const dispatchPointer = (x: number, y: number) => {
      const ev = new MouseEvent('pointermove', { clientX: x, clientY: y });
      window.dispatchEvent(ev);
    };

    // Первый pointermove запоминает стартовую точку и не строит отрезок
    dispatchPointer(200, 200);
    expect(applyCursorSpy).not.toHaveBeenCalled();

    // Второй pointermove передаёт отрезок (200, 200) -> (280, 220)
    nowMs += 16;
    dispatchPointer(280, 220);
    expect(applyCursorSpy).toHaveBeenCalledTimes(1);
    expect(applyCursorSpy).toHaveBeenLastCalledWith(
      200,
      200,
      280,
      220,
      expect.any(Number),
    );

    // blur сбрасывает последнюю точку, чтобы следующий pointermove не строил скачок через экран
    window.dispatchEvent(new Event('blur'));
    nowMs += 16;
    dispatchPointer(900, 500);
    expect(applyCursorSpy).toHaveBeenCalledTimes(1);

    // Следующее движение после восстановления точки снова передаёт отрезок
    nowMs += 16;
    dispatchPointer(920, 510);
    expect(applyCursorSpy).toHaveBeenCalledTimes(2);
    expect(applyCursorSpy).toHaveBeenLastCalledWith(
      900,
      500,
      920,
      510,
      expect.any(Number),
    );

    flushNextFrame(16);
    expect(mockCtx?.translate).toHaveBeenCalled();
    expect(rafSpy).toHaveBeenCalled();
    expect(perfNowSpy).toHaveBeenCalled();

    controller.destroy();
  });

  it('учитывает shouldDisable при старте, возобновлении и во время цикла кадров', () => {
    let disabled = true;
    const controller = setupSnowfall({
      flakeCount: 15,
      shouldDisable: () => disabled,
      random: createSeededRandom(88),
    });

    expect(controller.isRunning()).toBe(false);
    expect(rafCallbacks.size).toBe(0);

    disabled = false;
    controller.resume();
    expect(controller.isRunning()).toBe(true);
    expect(rafCallbacks.size).toBe(1);

    // Если shouldDisable становится true во время работы, цикл сам останавливается
    disabled = true;
    flushNextFrame(16);
    expect(controller.isRunning()).toBe(false);
    expect(rafCallbacks.size).toBe(0);

    controller.destroy();
  });

  it('безопасно работает как no-op при отсутствии 2D-контекста canvas', () => {
    mockCtx = null;

    const controller = setupSnowfall({
      flakeCount: 20,
      random: createSeededRandom(66),
    });

    expect(controller.isRunning()).toBe(false);
    expect(() => controller.resume()).not.toThrow();
    expect(() => controller.setScale(1.3)).not.toThrow();
    expect(() => controller.stop()).not.toThrow();
    expect(() => controller.destroy()).not.toThrow();
    expect(rafCallbacks.size).toBe(0);
  });

  it('останавливает цикл на stop() и полностью очищает DOM и слушатели на destroy()', () => {
    const removeWindowListenerSpy = jest.spyOn(window, 'removeEventListener');
    const removeDocListenerSpy = jest.spyOn(document, 'removeEventListener');

    const controller = setupSnowfall({
      flakeCount: 15,
      random: createSeededRandom(77),
    });

    expect(controller.isRunning()).toBe(true);
    controller.stop();
    expect(controller.isRunning()).toBe(false);
    expect(rafCallbacks.size).toBe(0);

    controller.resume();
    expect(controller.isRunning()).toBe(true);
    expect(rafCallbacks.size).toBe(1);

    controller.destroy();
    expect(controller.isRunning()).toBe(false);
    expect(rafCallbacks.size).toBe(0);
    expect(document.getElementById('vkb-snowfall-container')).toBeNull();
    expect(removeWindowListenerSpy).toHaveBeenCalledWith(
      'pointermove',
      expect.any(Function),
    );
    expect(removeWindowListenerSpy).toHaveBeenCalledWith(
      'blur',
      expect.any(Function),
    );
    expect(removeWindowListenerSpy).toHaveBeenCalledWith(
      'resize',
      expect.any(Function),
    );
    expect(removeDocListenerSpy).toHaveBeenCalledWith(
      'visibilitychange',
      expect.any(Function),
    );

    expect(getContextSpy).toHaveBeenCalled();
  });
});
