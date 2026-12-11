import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { SlideTransition } from '@lyri-cast/entities';
import { Application, Container, Graphics } from 'pixi.js';
import { SlideTransitionService } from '../../services/slide-transition.service';

@Component({
  selector: 'lyri-slide-transition-preview',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  styles: ':host { display: none; }',
})
export class SlideTransitionPreviewComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly transitions = inject(SlideTransitionService);
  private appPromise?: Promise<Application>;
  private app?: Application;
  private target?: HTMLElement;
  private version = 0;
  private scene?: { stage: Container; playing: boolean };

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clear();
      this.app?.destroy(true, { children: true });
    });
  }

  show(transition: SlideTransition, target: HTMLElement, manual = false): void {
    if (!manual && (this.target === target || window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      return;
    }
    this.clear();
    this.target = target;
    void this.play(transition, target, this.version);
  }

  hide(target: HTMLElement): void {
    if (this.target === target) this.clear();
  }

  private clear(): void {
    this.version++;
    this.target = undefined;
    this.app?.stop();
    this.app?.canvas.remove();
    if (this.scene) {
      const { stage, playing } = this.scene;
      stage.removeFromParent();
      if (!playing) stage.destroy({ children: true });
      this.scene = undefined;
    }
  }

  private async initApp(): Promise<Application> {
    const app = new Application();
    await app.init({ width: 320, height: 180, background: 0x111827, autoStart: false });
    if (this.destroyRef.destroyed) {
      app.destroy(true, { children: true });
      return app;
    }
    app.canvas.style.cssText = 'display: block; width: 100%; height: 100%; pointer-events: none;';
    app.canvas.setAttribute('aria-hidden', 'true');
    this.app = app;
    return app;
  }

  private async play(transition: SlideTransition, target: HTMLElement, version: number): Promise<void> {
    try {
      this.appPromise ??= this.initApp();
      const app = await this.appPromise;
      if (version !== this.version || !target.isConnected) return;

      const stage = new Container();
      const scene = { stage, playing: true };
      this.scene = scene;

      const oldScene = new Container();
      const newScene = new Container();
      oldScene.addChild(new Graphics()
        .rect(0, 0, app.screen.width, app.screen.height).fill(0x173654)
        .circle(108, 90, 47).fill(0x80ceff));
      newScene.addChild(new Graphics()
        .rect(0, 0, app.screen.width, app.screen.height).fill(0x174d3d)
        .roundRect(155, 42, 96, 96, 18).fill(0x71e7b8));

      stage.addChild(oldScene);
      app.stage.addChild(stage);
      app.render();
      target.appendChild(app.canvas);
      app.start();

      try {
        await this.transitions.executeTransition({
          app: { stage, screen: app.screen },
          oldScene,
          newScene,
          transition,
        });
      } finally {
        oldScene.destroy({ children: true });
        if (!newScene.parent) newScene.destroy({ children: true });
        scene.playing = false;
        if (this.scene === scene) {
          app.render();
          app.stop();
        } else {
          stage.destroy({ children: true });
        }
      }
    } catch (error) {
      if (!this.app) this.appPromise = undefined;
      if (version === this.version) this.clear();
      console.warn('[FreeSlide] Transition preview failed', error);
    }
  }
}
