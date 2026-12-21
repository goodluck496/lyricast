import { SnowFlake, SnowMotionModel } from './snow-motion';

export interface SnowfallEngineOptions {
  flakeCount: number;
  /** @deprecated Не используется в непрерывной canvas-модели, сохранён для обратной совместимости */
  showDurationMs?: number;
  /** @deprecated Не используется в непрерывной canvas-модели, сохранён для обратной совместимости */
  periodMs?: number;
  flakeColor: string;
  sizeScale?: number;
  shouldDisable?: () => boolean;
  random?: () => number;
}

export interface SnowfallEngineController {
  stop(): void;
  resume(): void;
  isRunning(): boolean;
  setScale(scale: number): void;
  destroy(): void;
}

interface PointerSample {
  x: number;
  y: number;
  timeMs: number;
}

const CONTAINER_ID = 'vkb-snowfall-container';
const STYLE_ID = 'vkb-snowfall-style';
const MAX_DPR = 2;

function createNoopController(): SnowfallEngineController {
  return {
    stop: () => undefined,
    resume: () => undefined,
    isRunning: () => false,
    setScale: () => undefined,
    destroy: () => undefined,
  };
}

/**
 * Canvas-движок снегопада на базе requestAnimationFrame и чистой модели SnowMotionModel.
 */
export class SnowfallEngine implements SnowfallEngineController {
  private static instance: SnowfallEngine | null = null;

  static setup(
    options: Partial<SnowfallEngineOptions> = {},
  ): SnowfallEngineController {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return createNoopController();
    }

    if (SnowfallEngine.instance) {
      if (options.sizeScale !== undefined) {
        SnowfallEngine.instance.setScale(options.sizeScale);
      }
      return SnowfallEngine.instance;
    }

    const flakeCount = options.flakeCount ?? 60;
    const flakeColor = options.flakeColor ?? '#ffffff';
    const sizeScale = options.sizeScale ?? 1;

    const { container, created } = SnowfallEngine.ensureContainer(CONTAINER_ID);
    if (!container) {
      return createNoopController();
    }

    const canvas = SnowfallEngine.ensureCanvas(container);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      if (created && container.parentElement) {
        container.parentElement.removeChild(container);
      }
      return createNoopController();
    }

    SnowfallEngine.ensureStyles(STYLE_ID);

    const engine = new SnowfallEngine(container, canvas, ctx, {
      flakeCount,
      showDurationMs: options.showDurationMs,
      periodMs: options.periodMs,
      flakeColor,
      sizeScale,
      shouldDisable: options.shouldDisable,
      random: options.random,
    });

    SnowfallEngine.instance = engine;
    return engine;
  }

  private readonly model: SnowMotionModel;
  private wantRunning = false;
  private rafId: number | null = null;
  private lastFrameTimeMs: number | null = null;
  private lastPointer: PointerSample | null = null;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private needsInitialSeed = false;

  private readonly handlePointerMove = (event: MouseEvent): void => {
    if (!this.wantRunning || document.hidden) {
      return;
    }

    const nowMs = performance.now();
    const x = event.clientX;
    const y = event.clientY;

    if (this.lastPointer) {
      const dtSec = Math.max((nowMs - this.lastPointer.timeMs) / 1000, 1 / 240);
      this.model.applyCursorSegment(
        this.lastPointer.x,
        this.lastPointer.y,
        x,
        y,
        dtSec,
      );
    }

    this.lastPointer = { x, y, timeMs: nowMs };
  };

  private readonly handleBlur = (): void => {
    this.lastPointer = null;
  };

  private readonly handleResize = (): void => {
    this.syncViewportAndCanvas();

    if (
      this.wantRunning &&
      this.needsInitialSeed &&
      this.viewportWidth > 0 &&
      this.viewportHeight > 0
    ) {
      this.model.seedInitialFlakes();
      this.needsInitialSeed = false;
    }
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.cancelAnimationLoop();
      this.lastPointer = null;
      return;
    }

    if (this.wantRunning && !this.options.shouldDisable?.()) {
      this.ensureAnimationLoop();
    }
  };

  private readonly handleFrame = (timestampMs: number): void => {
    this.rafId = null;

    if (!this.wantRunning || document.hidden) {
      return;
    }

    if (this.options.shouldDisable?.()) {
      this.stop();
      return;
    }

    const dtSec =
      this.lastFrameTimeMs === null
        ? 1 / 60
        : Math.max(0, (timestampMs - this.lastFrameTimeMs) / 1000);
    this.lastFrameTimeMs = timestampMs;

    if (this.viewportWidth > 0 && this.viewportHeight > 0) {
      this.model.step(dtSec);
      this.render();
    }

    this.ensureAnimationLoop();
  };

  private constructor(
    private readonly container: HTMLDivElement,
    private readonly canvas: HTMLCanvasElement,
    private readonly ctx: CanvasRenderingContext2D,
    private readonly options: SnowfallEngineOptions,
  ) {
    this.model = new SnowMotionModel({
      flakeCount: options.flakeCount,
      sizeScale: options.sizeScale,
      random: options.random,
    });

    this.syncViewportAndCanvas();
    this.attachListeners();
    this.resume();
  }

  stop(): void {
    this.wantRunning = false;
    this.cancelAnimationLoop();
    this.lastPointer = null;
    this.clearCanvas();
    this.container.classList.remove('snow--active');
  }

  resume(): void {
    if (this.options.shouldDisable?.()) {
      return;
    }

    this.wantRunning = true;
    this.container.classList.add('snow--active');

    if (this.model.getFlakes().length === 0) {
      if (this.viewportWidth > 0 && this.viewportHeight > 0) {
        this.model.seedInitialFlakes();
        this.needsInitialSeed = false;
      } else {
        this.needsInitialSeed = true;
      }
    }

    if (!document.hidden) {
      this.ensureAnimationLoop();
    }
  }

  isRunning(): boolean {
    return this.wantRunning;
  }

  setScale(scale: number): void {
    this.model.setScale(scale);
  }

  destroy(): void {
    this.stop();
    this.detachListeners();
    this.model.clear();

    if (this.container.parentElement) {
      this.container.parentElement.removeChild(this.container);
    }

    SnowfallEngine.instance = null;
  }

  private attachListeners(): void {
    window.addEventListener('pointermove', this.handlePointerMove, {
      passive: true,
    });
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('resize', this.handleResize, { passive: true });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private detachListeners(): void {
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener(
      'visibilitychange',
      this.handleVisibilityChange,
    );
  }

  private syncViewportAndCanvas(): void {
    const width = Math.max(0, window.innerWidth || 0);
    const height = Math.max(0, window.innerHeight || 0);
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

    this.viewportWidth = width;
    this.viewportHeight = height;

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.model.setViewport(width, height);
  }

  private ensureAnimationLoop(): void {
    if (this.rafId !== null || !this.wantRunning || document.hidden) {
      return;
    }
    this.rafId = window.requestAnimationFrame(this.handleFrame);
  }

  private cancelAnimationLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastFrameTimeMs = null;
  }

  private clearCanvas(): void {
    if (this.viewportWidth > 0 && this.viewportHeight > 0) {
      this.ctx.clearRect(0, 0, this.viewportWidth, this.viewportHeight);
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.viewportWidth, this.viewportHeight);

    const color = this.options.flakeColor;
    const flakes = this.model.getFlakes();

    for (const flake of flakes) {
      if (flake.opacity <= 0.005) {
        continue;
      }
      this.drawFlake(ctx, flake, color);
    }
  }

  private drawFlake(
    ctx: CanvasRenderingContext2D,
    flake: SnowFlake,
    color: string,
  ): void {
    const radius = flake.size * 0.5;

    ctx.save();
    ctx.globalAlpha = flake.opacity;
    ctx.translate(flake.x, flake.y);
    ctx.rotate(flake.rotation);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    if (flake.softness > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = flake.softness * Math.max(1.5, radius * 0.8);
    }

    if (flake.shape === 'soft') {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Геометрическая 6-лучевая снежинка без системных эмодзи-глифов
      ctx.lineWidth = Math.max(0.75, radius * 0.22);
      ctx.lineCap = 'round';

      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI) / 3;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        ctx.moveTo(0, 0);
        ctx.lineTo(cosA * radius, sinA * radius);

        if (flake.shape === 'star' && radius >= 2.8) {
          const branchStart = radius * 0.58;
          const branchLen = radius * 0.34;
          const bx = cosA * branchStart;
          const by = sinA * branchStart;

          ctx.moveTo(bx, by);
          ctx.lineTo(
            bx + Math.cos(angle + 0.55) * branchLen,
            by + Math.sin(angle + 0.55) * branchLen,
          );
          ctx.moveTo(bx, by);
          ctx.lineTo(
            bx + Math.cos(angle - 0.55) * branchLen,
            by + Math.sin(angle - 0.55) * branchLen,
          );
        }
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, Math.max(0.6, radius * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private static ensureStyles(styleId: string): void {
    const existing = document.getElementById(styleId);
    if (existing instanceof HTMLStyleElement) {
      return;
    }

    const styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.type = 'text/css';
    styleEl.textContent = `
  .snow {
    position: fixed;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
    z-index: 2147483647;
    opacity: 0;
    transition: opacity 0.35s ease;
    transform: translateZ(0);
    backface-visibility: hidden;
  }

  .snow--active {
    opacity: 1;
  }

  .snow__canvas {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
`;
    document.head.appendChild(styleEl);
  }

  private static ensureContainer(containerId: string): {
    container: HTMLDivElement | null;
    created: boolean;
  } {
    const existing = document.getElementById(containerId);
    if (existing instanceof HTMLDivElement) {
      return { container: existing, created: false };
    }

    const body = document.body;
    if (!body) {
      return { container: null, created: false };
    }

    const container = document.createElement('div');
    container.id = containerId;
    container.className = 'snow';
    body.appendChild(container);
    return { container, created: true };
  }

  private static ensureCanvas(container: HTMLDivElement): HTMLCanvasElement {
    const existing = container.querySelector('canvas');
    if (existing instanceof HTMLCanvasElement) {
      return existing;
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'snow__canvas';
    container.appendChild(canvas);
    return canvas;
  }
}
