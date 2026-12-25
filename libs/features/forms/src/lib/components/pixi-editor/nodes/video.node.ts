import { DestroyOptions, Sprite, Texture, VideoSource } from 'pixi.js';
import { NodeBase } from './base.node';

export class VideoNode extends NodeBase {
  public sprite: Sprite;
  public assetId?: string; // For locally stored assets
  private video?: HTMLVideoElement;
  private ownedTexture?: Texture;
  private cancelLoad?: () => void;
  public ready: Promise<void> = Promise.resolve();
  public url = ''; // For external URLs

  get videoUrl(): string {
    // For serialization, we prioritize assetId, otherwise use url
    return this.assetId || this.url;
  }

  constructor(initialSource?: string, isCastingMode = false, scale = 1) {
    super(isCastingMode);
    this.sprite = new Sprite(Texture.WHITE);
    this.sprite.anchor.set(0.5);
    this.addChild(this.sprite);
    this.addChild(this.handlesContainer);
    this.drawHandles(true);

    if (initialSource) {
      this.url = initialSource;
      this.ready = this.setVideo(initialSource);
    }
  }

  async setVideo(source: string): Promise<void> {
    this.releaseVideo();
    const video = document.createElement('video');
    this.video = video;
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    try {
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => {
          video.removeEventListener('loadeddata', loaded);
          video.removeEventListener('error', failed);
          this.cancelLoad = undefined;
        };
        const loaded = () => { cleanup(); resolve(); };
        const failed = () => { cleanup(); reject(new Error('Не удалось загрузить видео')); };
        this.cancelLoad = () => { cleanup(); resolve(); };
        video.addEventListener('loadeddata', loaded, { once: true });
        video.addEventListener('error', failed, { once: true });
        video.src = source;
        video.load();
      });
      if (this.destroyed || this.video !== video) return;
      const texture = new Texture({ source: new VideoSource({ resource: video, autoPlay: false }) });
      this.ownedTexture = texture;
      this.sprite.texture = texture;
      this.applyBoxSize(this.w, this.h);
    } catch (error) {
      if (!this.destroyed && this.video === video) console.warn('[VideoNode]', error);
    }
  }

  private releaseVideo(): void {
    this.cancelLoad?.();
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
      this.video = undefined;
    }
    this.ownedTexture?.destroy(true);
    this.ownedTexture = undefined;
  }

  applyBoxSize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.drawFrame();
    this.drawHandles();
    if (this.sprite.texture) {
      const { width, height } = this.sprite.texture;
      const scale = Math.min(this.w / width, this.h / height);
      this.sprite.position.set(this.w / 2, this.h / 2);
      this.sprite.scale.set(scale);
    }
  }

  override destroy(options?: DestroyOptions | boolean): void {
    this.releaseVideo();
    super.destroy(options);
  }
}
