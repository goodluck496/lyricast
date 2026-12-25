import { inject, Injectable } from '@angular/core';
import { Application, Container, Graphics, Texture } from 'pixi.js';
import { EditorStore } from './editor-store.service';

@Injectable()
export class SceneViewportService {
  private readonly store = inject(EditorStore);

  public app!: Application;
  public world!: Container;
  public aspectRatio!: '16:9' | '4:3' | 'none';

  private sceneBounds?: Container;
  public sceneWidth = 1920;
  public sceneHeight = 1080;
  public baseSceneWidth = 1920;
  public baseSceneHeight = 1080;

  private canonicalCanvasSize?: { width: number; height: number };

  getSceneBounds(): { x: number; y: number; width: number; height: number } {
    // Возвращаем фактическое положение и размер сцены в координатах stage
    return {
      x: this.world.x,
      y: this.world.y,
      width: this.sceneWidth,
      height: this.sceneHeight,
    };
  }

  updateSceneBounds() {
    const canvasWidth = this.app.screen.width;
    const canvasHeight = this.app.screen.height;
    // A hidden host must not replace the slide coordinate system with zero dimensions.
    if (canvasWidth <= 0 || canvasHeight <= 0) return;
    this.canonicalCanvasSize ??= { width: canvasWidth, height: canvasHeight };
    const canonical = this.canonicalCanvasSize;
    const zoom = this.store.snapshot((s) => s.zoom);
    const margin = this.aspectRatio === 'none' ? 1 : 0.9;

    if (this.aspectRatio === 'none') {
      this.baseSceneWidth = canonical.width;
      this.baseSceneHeight = canonical.height;
    } else {
      const ratio = this.aspectRatio === '16:9' ? 16 / 9 : 4 / 3;
      this.baseSceneWidth = Math.min(canonical.width, canonical.height * ratio) * margin;
      this.baseSceneHeight = this.baseSceneWidth / ratio;
    }
    // Slide coordinates stay stable; only the viewing transform follows the host.
    this.sceneWidth = this.baseSceneWidth;
    this.sceneHeight = this.baseSceneHeight;
    const fitScale = Math.min(
      canvasWidth * margin / this.sceneWidth,
      canvasHeight * margin / this.sceneHeight
    );
    const viewScale = fitScale * zoom;
    this.world.scale.set(viewScale);
    this.world.x = (canvasWidth - this.sceneWidth * viewScale) / 2;
    this.world.y = (canvasHeight - this.sceneHeight * viewScale) / 2;

    if (this.sceneBounds) {
      this.world.removeChild(this.sceneBounds);
      this.sceneBounds.destroy();
    }

    // Рисуем рамку в локальных координатах (0,0) контейнера world
    const g = new Graphics();
    g.setStrokeStyle({ width: 2 / viewScale, color: 0xff6b6b, alpha: 0.8 });

    const dashLength = 10 / viewScale;
    const gapLength = 5 / viewScale;

    for (let i = 0; i < this.sceneWidth; i += dashLength + gapLength) {
      const len = Math.min(dashLength, this.sceneWidth - i);
      g.moveTo(i, 0).lineTo(i + len, 0);
    }
    for (let i = 0; i < this.sceneHeight; i += dashLength + gapLength) {
      const len = Math.min(dashLength, this.sceneHeight - i);
      g.moveTo(this.sceneWidth, i).lineTo(this.sceneWidth, i + len);
    }
    for (let i = 0; i < this.sceneWidth; i += dashLength + gapLength) {
      const len = Math.min(dashLength, this.sceneWidth - i);
      g.moveTo(this.sceneWidth - i, this.sceneHeight).lineTo(this.sceneWidth - i - len, this.sceneHeight);
    }
    for (let i = 0; i < this.sceneHeight; i += dashLength + gapLength) {
      const len = Math.min(dashLength, this.sceneHeight - i);
      g.moveTo(0, this.sceneHeight - i).lineTo(0, this.sceneHeight - i - len);
    }

    g.stroke();
    this.sceneBounds = g;
    this.world.addChild(this.sceneBounds);
  }

  createGridTexture(size = 20, line = 1, alpha = 0.08) {
    const cvs = document.createElement('canvas');
    cvs.width = size;
    cvs.height = size;
    const ctx = cvs.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.fillRect(size - line, 0, line, size);
    ctx.fillRect(0, size - line, size, line);
    return Texture.from(cvs);
  }
}
