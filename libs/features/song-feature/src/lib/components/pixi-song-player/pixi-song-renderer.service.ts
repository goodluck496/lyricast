import type { SlideTransition } from '@lyri-cast/entities';
import { resolveSongTransition } from './song-transition-groups';
import { Injectable, NgZone, signal } from '@angular/core';
import { Application, Container, Graphics, Rectangle, Text } from 'pixi.js';
import {
  CastingAppearance,
  SlideTransitionService,
} from '@lyri-cast/common-browser';
import { inject } from '@angular/core';
import { songHtmlToText } from './song-pixi-frame';

interface Frame {
  songNumber: number | null;
  progress: number;
  index: number | null;
  sequenceKey: string;
  text: string;
  title: string;
  appearance: CastingAppearance;
}

@Injectable()
export class PixiSongRenderer {
  private readonly transitions = inject(SlideTransitionService);
  private readonly zone = inject(NgZone);
  readonly error = signal('');
  readonly renderMs = signal(0);
  private app?: Application;
  private observer?: ResizeObserver;
  private scene?: Container;
  private readonly contentStage = new Container();
  private overlay?: Container;
  private displayedProgress = 0;
  private pending?: Frame;
  private busy = false;
  private destroyed = false;
  private lastText = '';
  private lastIndex: number | null = null;
  private lastSequenceKey = '';

  mount(host: HTMLElement): Promise<void> {
    return this.zone.runOutsideAngular(() => this.initialize(host));
  }

  private async initialize(host: HTMLElement): Promise<void> {
    const app = new Application();
    try {
      await app.init({
        width: Math.max(1, host.clientWidth),
        height: Math.max(1, host.clientHeight),
        backgroundAlpha: 0,
        antialias: true,
        autoStart: false,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });
      if (this.destroyed) {
        app.destroy(true, { children: true });
        return;
      }
      this.app = app;
      app.canvas.style.cssText = 'display:block;width:100%;height:100%';
      app.canvas.setAttribute('role', 'img');
      app.canvas.setAttribute('aria-label', 'Текст песни — Pixi');
      host.appendChild(app.canvas);
      this.observer = new ResizeObserver(() => {
        if (this.destroyed) return;
        app.renderer.resize(
          Math.max(1, host.clientWidth),
          Math.max(1, host.clientHeight)
        );
        this.resizeStage();
        app.render();
      });
      this.observer.observe(host);
      this.resizeStage();
      void this.pump();
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'Не удалось запустить Pixi'
      );
      if (app.renderer) app.destroy(true, { children: true });
    }
  }

  request(text: string, title: string, appearance: CastingAppearance, index: number | null = null, sequenceKey = '', songNumber: number | null = null, progress = 0): void {
    this.pending = { text, title, appearance, index, sequenceKey, songNumber, progress };
    this.zone.runOutsideAngular(() => {
      void this.pump();
    });
  }

  private resizeStage(): void {
    if (!this.app) return;
    const scale = Math.min(
      this.app.screen.width / 1920,
      this.app.screen.height / 1080
    );
    this.app.stage.scale.set(scale);
    this.app.stage.position.set(
      (this.app.screen.width - 1920 * scale) / 2,
      (this.app.screen.height - 1080 * scale) / 2
    );
  }

  private async pump(): Promise<void> {
    if (this.busy || !this.app || this.destroyed) return;
    this.busy = true;
    const app = this.app;
    try {
      while (this.pending && !this.destroyed) {
        const frame = this.pending;
        this.pending = undefined;
        const started = performance.now();
        const family = frame.appearance.fontFamily;
        await document.fonts.load(
          `${frame.appearance.fontWeight} 48px ${family}`
        );
        if (this.destroyed) break;
        const scene = this.createScene(frame);
        this.renderMs.set(Math.round((performance.now() - started) * 10) / 10);
        const oldScene = this.scene;
        const configuredTransition: SlideTransition = frame.appearance.songTransition ?? {
          type: 'fade',
          duration: 350,
          easing: 'easeInOut',
        };
        const direction = frame.sequenceKey === this.lastSequenceKey && frame.index !== null && this.lastIndex !== null && frame.index < this.lastIndex ? 'prev' : 'next';
        const transition = resolveSongTransition(configuredTransition, frame.appearance.songTransitionInverted, direction);
        const overlay = this.createOverlay(frame);
        this.overlay?.destroy({ children: true });
        this.overlay = overlay.container;
        app.stage.removeChildren();
        app.stage.addChild(this.contentStage);
        app.stage.addChild(overlay.container);
        app.start();
        const progressAnimation = this.animateProgress(overlay.fill, frame.text ? frame.progress : 0, 350);
        if (
          oldScene &&
          frame.text !== this.lastText &&
          frame.text &&
          this.lastText
        ) {
          await this.transitions.executeTransition({
            app: { stage: this.contentStage, screen: new Rectangle(0, 0, 1920, 1080) },
            oldScene,
            newScene: scene,
            transition,
          });
        } else {
          this.contentStage.removeChildren();
          this.contentStage.addChild(scene);
        }
        await progressAnimation;
        oldScene?.destroy({ children: true });
        this.scene = scene;
        this.lastText = frame.text;
        this.lastIndex = frame.index;
        this.lastSequenceKey = frame.sequenceKey;
        app.stop();
        app.render();
      }
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'Ошибка вывода песни'
      );
      app.stop();
    } finally {
      this.busy = false;
      if (this.destroyed) app.destroy(true, { children: true });
    }
  }

  private createScene(frame: Frame): Container {
    const scene = new Container();
    if (!frame.text) return scene;
    const appearance = frame.appearance;
    const text = new Text({
      text: songHtmlToText(frame.text),
      style: {
        fontFamily: appearance.fontFamily,
        fontWeight: appearance.fontWeight,
        fontSize: appearance.maxFontSize,
        fill: appearance.textColor,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: 1800,
        breakWords: true,
        dropShadow: {
          color: appearance.shadowColor,
          blur: appearance.shadowBlur,
          distance: Math.hypot(
            appearance.shadowOffsetX,
            appearance.shadowOffsetY
          ),
          angle: Math.atan2(appearance.shadowOffsetY, appearance.shadowOffsetX),
        },
      },
    });
    let low = appearance.minFontSize,
      high = appearance.maxFontSize,
      best = low;
    const contentHeight = Math.min(880, 1080 - 2 * (46 + (appearance.songSectionFontSize ?? 64) * 1.35));
    while (low <= high) {
      const size = Math.floor((low + high) / 2);
      text.style.fontSize = size;
      text.style.lineHeight = size * 1.35;
      if (text.width <= 1800 && text.height <= contentHeight) {
        best = size;
        low = size + 1;
      } else high = size - 1;
    }
    text.style.fontSize = best;
    text.style.lineHeight = best * 1.35;
    text.anchor.set(0.5);
    text.position.set(960, 540);
    scene.addChild(text);
    return scene;
  }

  private createOverlay(frame: Frame): { container: Container; fill: Graphics } {
    const container = new Container();
    const fill = new Graphics();
    if (!frame.text) return { container, fill };
    const appearance = frame.appearance;
    const heading = new Text({
      text: frame.title,
      style: {
        fontFamily: appearance.fontFamily,
        fontSize: appearance.songSectionFontSize ?? 64,
        fill: appearance.textColor,
        fontWeight: appearance.fontWeight,
      },
    });
    heading.alpha = 0.7;
    heading.position.set(32, 22);
    container.addChild(heading);
    if (frame.songNumber !== null) {
      const number = new Text({
        text: `\u2116 ${frame.songNumber}`,
        style: { fontFamily: frame.appearance.fontFamily, fontSize: appearance.songSectionFontSize ?? 64,
          fill: frame.appearance.textColor, fontWeight: frame.appearance.fontWeight },
      });
      number.anchor.set(1, 0);
      number.position.set(1888, 22);
      number.alpha = 0.7;
      container.addChild(number);
    }
    const track = new Graphics().rect(0, 1072, 1920, 8)
      .fill({ color: frame.appearance.textColor, alpha: 0.18 });
    fill.rect(0, 0, 1920, 8).fill({ color: frame.appearance.textColor, alpha: 0.75 });
    fill.position.set(0, 1072);
    fill.scale.x = this.displayedProgress;
    container.addChild(track);
    container.addChild(fill);
    return { container, fill };
  }

  private animateProgress(fill: Graphics, target: number, duration: number): Promise<void> {
    const from = this.displayedProgress;
    const to = Math.max(0, Math.min(1, target));
    if (from === to) return Promise.resolve();
    return new Promise(resolve => {
      const started = performance.now();
      const tick = () => {
        if (this.destroyed) { resolve(); return; }
        const t = Math.min(1, (performance.now() - started) / duration);
        this.displayedProgress = from + (to - from) * t * (2 - t);
        fill.scale.x = this.displayedProgress;
        if (t < 1) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.pending = undefined;
    this.observer?.disconnect();
    if (!this.busy) this.app?.destroy(true, { children: true });
  }
}
