import type { NativeImage } from 'electron';

type VideoImage = Pick<NativeImage, 'getSize' | 'resize' | 'toBitmap'>;

interface VideoTarget {
  width: number;
  height: number;
  adaptiveFps?: boolean;
}

// Keep scaling and idle pacing independent of the SDK used to encode the frame.
export class NdiVideoOutput {
  private frame?: VideoImage;
  private bitmap?: Buffer;
  private lastSent = -Infinity;
  private clients = 0;
  private sending = false;

  constructor(private readonly target: VideoTarget) {}

  async send(
    image: VideoImage,
    clients: number,
    write: (data: Buffer) => Promise<void>,
    now = performance.now()
  ): Promise<void> {
    if (this.sending) return;
    const joined = clients > this.clients;
    this.clients = clients;
    if (!clients) return;

    const { width, height, adaptiveFps } = this.target;
    const idle = adaptiveFps && !joined && now - this.lastSent < 200;
    if (image !== this.frame) {
      const size = image.getSize();
      if (!size.width || !size.height) return;
      const scaled = size.width === width && size.height === height
        ? image
        : image.resize({ width, height, quality: 'good' });
      // Own the pixels across asynchronous sends and repeated static frames.
      const pixels = scaled.toBitmap({ scaleFactor: 1 });
      if (pixels.length !== width * height * 4) {
        throw new Error('Unexpected NDI bitmap size');
      }
      this.frame = image;
      // Chromium can repaint an unchanged background at the full frame rate.
      if (idle && this.bitmap?.equals(pixels)) return;
      this.bitmap = pixels;
    } else if (idle) {
      return;
    }

    if (!this.bitmap) return;
    this.sending = true;
    try {
      await write(this.bitmap);
      this.lastSent = now;
    } catch (error) {
      this.lastSent = -Infinity;
      throw error;
    } finally {
      this.sending = false;
    }
  }
}
