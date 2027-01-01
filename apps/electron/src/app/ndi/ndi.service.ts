import { BrowserWindow, NativeImage, Session, WebContents, WebFrameMain } from 'electron';
import App, { DEFAULT_WEB_PREF } from '../app';
import {
  APP_COMMON_ACTIONS, outputChannelPage, ndiStreamConfig, ndiFps, NDI_RESOLUTIONS,
  NdiPreviewCursor, NdiPreviewFrame, NdiPreviewInput, NdiStreamConfig, OutputChannelConfig,
} from '@lyri-cast/common-electron';
import { NdiVideoOutput } from './ndi-video-output';
import { NdiPreviewInputForwarder } from './ndi-preview-input';
import { ElectronCommonEvents } from '../events/events.types';

declare const __non_webpack_require__: any;

export interface NdiStatus {
  available: boolean;
  activeStreams: string[];
  version?: string;
  error?: string;
}

interface ActiveStreamSession {
  config: NdiStreamConfig;
  sender: any;
  offscreenWindow: BrowserWindow;
  active: boolean;
  closed: Promise<void>;
  previewFrame?: NativeImage;
  previewRevision: number;
  previewInput?: NdiPreviewInputForwarder;
}

export class NdiBroadcasterService {
  private static instance: NdiBroadcasterService | null = null;
  private isNdiAvailable = false;
  private activeStreams = new Map<string, ActiveStreamSession>();
  private readonly pendingStarts = new Map<string, Promise<boolean>>();
  private grandi: any = null;
  private readonly captureSessions = new WeakSet<Session>();
  private readonly pendingAudioCaptures = new WeakSet<WebFrameMain>();

  public static getInstance(): NdiBroadcasterService {
    if (!NdiBroadcasterService.instance) {
      NdiBroadcasterService.instance = new NdiBroadcasterService();
    }
    return NdiBroadcasterService.instance;
  }

  constructor() {
    this.detectNdiRuntime();
  }

  private detectNdiRuntime(): boolean {
    try {
      const dynamicRequire =
        typeof __non_webpack_require__ !== 'undefined'
          ? __non_webpack_require__
          : typeof require !== 'undefined'
            ? require
            : null;

      if (dynamicRequire) {
        this.grandi = dynamicRequire('grandi');
        if (this.grandi && typeof this.grandi.send === 'function') {
          this.isNdiAvailable = true;
          const ver = this.grandi.version?.() || 'v6.x';
          console.log(`[NDI] Native NDI 6 SDK initialized successfully (${ver}).`);
          return true;
        }
      }
      return false;
    } catch (err) {
      this.isNdiAvailable = false;
      this.grandi = null;
      console.log(
        '[NDI] Native NDI runtime could not be loaded. Graceful fallback active.',
        err
      );
      return false;
    }
  }

  public getStatus(): NdiStatus {
    const activeStreamNames = Array.from(this.activeStreams.values()).map(
      (s) => s.config.streamName
    );
    return {
      available: this.isNdiAvailable,
      activeStreams: activeStreamNames,
      version: this.isNdiAvailable
        ? this.grandi?.version?.() || 'NDI 6.x'
        : undefined,
      error: this.isNdiAvailable
        ? undefined
        : 'NDI SDK не доступен в текущем окружении.',
    };
  }

  public getConnectedClients(channelId: string): number {
    const session = this.activeStreams.get(channelId);
    if (!session || !session.sender) return 0;
    try {
      return session.sender.connections?.() || 0;
    } catch {
      return 0;
    }
  }

  public async startBroadcast(config: NdiStreamConfig): Promise<boolean> {
    const pending = this.pendingStarts.get(config.channelId);
    if (pending) {
      await pending;
      // A manual cast can arrive while autostart is creating the same sender.
      // Reconcile the latest route/config after creation, without losing the request.
      return this.startBroadcast(config);
    }
    const start = this.startOrReuseBroadcast(config);
    this.pendingStarts.set(config.channelId, start);
    try {
      return await start;
    } finally {
      if (this.pendingStarts.get(config.channelId) === start) {
        this.pendingStarts.delete(config.channelId);
      }
    }
  }

  private async startOrReuseBroadcast(config: NdiStreamConfig): Promise<boolean> {
    if (!this.isNdiAvailable || !this.grandi) {
      console.warn(
        `[NDI] Cannot start stream "${config.streamName}": NDI SDK not available.`
      );
      return false;
    }

    const existing = this.activeStreams.get(config.channelId);
    const page = outputChannelPage({ id: config.channelId, role: config.role }, config.castingPath);
    if (existing?.active && !existing.offscreenWindow.isDestroyed() &&
      existing.config.streamName === config.streamName &&
      existing.config.role === config.role &&
      ndiFps(existing.config.fps) === ndiFps(config.fps) &&
      existing.config.width === config.width && existing.config.height === config.height &&
      !!existing.config.adaptiveFps === !!config.adaptiveFps &&
      !!existing.config.hasAlpha === !!config.hasAlpha) {
      // OPEN_PAGE changes the song/Bible route without recreating the native sender.
      existing.config = config;
      existing.offscreenWindow.webContents.send(ElectronCommonEvents.RECEIVE, JSON.stringify({
        event: APP_COMMON_ACTIONS.openPage, payload: page, targetChannelId: config.channelId,
      }));
      return true;
    }
    if (existing) {
      await this.stopBroadcast(config.channelId);
    }

    try {
      console.log(
        `[NDI] Initializing NDI stream "${config.streamName}" for channel ${config.channelId} (role: ${config.role})...`
      );

      const sender = await this.grandi.send({
        name: config.streamName,
        clockVideo: false,
        clockAudio: false,
      });

      const renderSize = NDI_RESOLUTIONS['1080p'];
      const { width, height } = Object.values(NDI_RESOLUTIONS).find(
        (size) => size.height === config.height && (!config.width || size.width === config.width)
      ) ?? renderSize;
      const fps = ndiFps(config.fps);
      const output = new NdiVideoOutput({
        width,
        height,
        adaptiveFps: fps > 5 && config.adaptiveFps,
      });

      // Create virtual offscreen BrowserWindow
      const offscreenWin = new BrowserWindow({
        show: false,
        ...renderSize,
        useContentSize: true,
        backgroundColor: '#000000',
        webPreferences: {
          ...DEFAULT_WEB_PREF,
          offscreen: true,
          backgroundThrottling: false,
          nodeIntegration: false,
          sandbox: false,
          autoplayPolicy: 'no-user-gesture-required',
        },
      });

      // Register offscreen window in App.castingWindows so it receives IPC sync events
      const procId = offscreenWin.webContents.getProcessId();
      App.castingWindows.set(config.channelId, offscreenWin);
      App.castingWindowProcessIds.set(procId, config.channelId);
      App.openedWindowTypesByProcess[procId] = 'CASTING' as any;

      // Determine target route according to role
      const targetUrl = new URL(App.getBaseUrl());
      targetUrl.pathname = '/' + page.path.map(encodeURIComponent).join('/');
      for (const [key, value] of Object.entries(page.queryParams)) targetUrl.searchParams.set(key, value);

      offscreenWin.webContents.setFrameRate(fps);

      let finishClosing = () => {};
      const closed = new Promise<void>(resolve => { finishClosing = resolve; });
      const session: ActiveStreamSession = {
        config,
        sender,
        offscreenWindow: offscreenWin,
        active: true,
        closed,
        previewRevision: 0,
      };
      let frameErrorReported = false;
      const reportFrameError = (error: unknown) => {
        if (!frameErrorReported) {
          console.error(`[NDI] Failed to send video for "${config.streamName}":`, error);
          frameErrorReported = true;
        }
      };

      // A static slide may never repaint after a receiver connects.
      offscreenWin.webContents.on('paint', (_event, _dirty, image) => {
        if (image.isEmpty()) return;
        session.previewFrame = image;
        session.previewRevision++;
      });

      // Sample the latest paint at the configured rate, without queuing stale frames.
      const writeFrame = (data: Buffer): Promise<void> => sender.video({
        xres: width,
        yres: height,
        frameRateN: fps,
        frameRateD: 1,
        pictureAspectRatio: width / height,
        fourCC: this.grandi.FourCC.BGRA,
        frameFormatType: this.grandi.FrameType.Progressive,
        lineStrideBytes: width * 4,
        data,
      });
      const sendLatestFrame = async () => {
        const image = session.previewFrame;
        if (!image || !session.active) return;
        try {
          await output.send(image, sender.connections(), writeFrame);
        } catch (error) {
          reportFrameError(error);
        }
      };
      const videoTimer = setInterval(sendLatestFrame, 1000 / fps);

      this.activeStreams.set(config.channelId, session);
      offscreenWin.once('closed', async () => {
        session.active = false;
        clearInterval(videoTimer);
        App.castingWindowProcessIds.delete(procId);
        delete App.openedWindowTypesByProcess[procId];
        if (App.castingWindows.get(config.channelId) === offscreenWin) {
          App.castingWindows.delete(config.channelId);
        }
        if (this.activeStreams.get(config.channelId) === session) {
          this.activeStreams.delete(config.channelId);
        }
        try {
          await sender.destroy();
        } catch (error) {
          console.error(`[NDI] Failed to release sender for ${config.channelId}:`, error);
        } finally {
          finishClosing();
        }
      });
      // A full renderer reload destroys its AudioContext while the NDI sender survives.
      // Media playback also retries a previously failed/ended capture; preload is idempotent.
      let audioErrorReported = false;
      const ensureAudioCapture = () => {
        if (!session.active || offscreenWin.isDestroyed()) return;
        void this.startAudioCapture(offscreenWin.webContents).then(() => {
          audioErrorReported = false;
        }).catch((error) => {
          if (!audioErrorReported) {
            console.error(`[NDI] Не удалось захватить звук "${config.streamName}".`, error);
            audioErrorReported = true;
          }
        });
      };
      offscreenWin.webContents.on('did-finish-load', ensureAudioCapture);
      offscreenWin.webContents.on('media-started-playing', ensureAudioCapture);
      try {
        await offscreenWin.loadURL(targetUrl.href);
        offscreenWin.webContents.invalidate();
      } catch (error) {
        if (!offscreenWin.isDestroyed()) offscreenWin.destroy();
        throw error;
      }

      console.log(
        `[NDI] Stream "${config.streamName}" is now LIVE on local network at ${width}x${height} @ ${fps}fps!`
      );
      return true;
    } catch (err) {
      console.error(
        `[NDI] Failed to start NDI broadcast for channel ${config.channelId}:`,
        err
      );
      return false;
    }
  }

  public async stopBroadcast(channelId: string): Promise<void> {
    const session = this.activeStreams.get(channelId);
    if (!session) return;

    session.active = false;
    if (!session.offscreenWindow.isDestroyed()) {
      session.offscreenWindow.destroy();
    }
    await session.closed;
    console.log(`[NDI] Stopped stream for channel ${channelId}`);
  }

  public hasDedicatedRoute(channelId: string): boolean {
    const session = this.activeStreams.get(channelId);
    return !!session && session.config.role !== 'main';
  }

  public getPreviewFrame(channelId: string, cursor?: NdiPreviewCursor): NdiPreviewFrame {
    const session = this.freeSlidePreview(channelId);
    if (!session?.previewFrame) return { kind: 'waiting' };

    const windowId = session.offscreenWindow.webContents.id;
    const revision = session.previewRevision;
    if (cursor?.windowId === windowId && cursor.revision === revision) return { kind: 'unchanged' };
    const image = session.previewFrame;
    const width = image.getSize().width;
    const preview = width > 960 ? image.resize({ width: 960 }) : image;
    return {
      kind: 'frame',
      cursor: { windowId, revision },
      jpeg: preview.toJPEG(75).toString('base64'),
    };
  }

  public sendPreviewInput(channelId: string, input: NdiPreviewInput): void {
    const session = this.freeSlidePreview(channelId);
    if (!session || !input || !['move', 'down', 'up', 'wheel'].includes(input.type)
      || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return;

    const contents = session.offscreenWindow.webContents;
    if (contents.id !== input.windowId) return;
    const [width, height] = session.offscreenWindow.getContentSize();
    const zoom = contents.getZoomFactor();
    const x = Math.max(0, Math.min(Math.floor(width / zoom) - 1, Math.floor(input.x * width / zoom)));
    const y = Math.max(0, Math.min(Math.floor(height / zoom) - 1, Math.floor(input.y * height / zoom)));
    try {
      session.previewInput ??= new NdiPreviewInputForwarder(contents);
      session.previewInput.send({
        ...input,
        deltaX: this.previewWheelDelta(input.deltaX),
        deltaY: this.previewWheelDelta(input.deltaY),
      }, { x, y });
    } catch (error) {
      console.warn('[NDI] Не удалось подключить управление превью', error);
    }
  }

  private freeSlidePreview(channelId: string): ActiveStreamSession | undefined {
    const session = this.activeStreams.get(channelId);
    if (!session || session.offscreenWindow.isDestroyed()) return;
    const url = session.offscreenWindow.webContents.getURL();
    if (!URL.canParse(url)) return;
    const { origin, pathname } = new URL(url);
    if (origin === new URL(App.getBaseUrl()).origin && pathname === '/free-slider-feature/casting') {
      return session;
    }
  }

  private previewWheelDelta(delta = 0): number {
    return Number.isFinite(delta) ? Math.max(-1000, Math.min(1000, delta)) : 0;
  }

  private async startAudioCapture(contents: WebContents): Promise<void> {
    const session = contents.session;
    if (!this.captureSessions.has(session)) {
      session.setDisplayMediaRequestHandler(({ frame, audioRequested, videoRequested }, respond) => {
        if (frame && audioRequested && videoRequested && this.pendingAudioCaptures.delete(frame)) {
          respond({ video: frame, audio: frame });
        } else {
          respond({});
        }
      });
      this.captureSessions.add(session);
    }
    const frame = contents.mainFrame;
    this.pendingAudioCaptures.add(frame);
    try {
      await contents.executeJavaScript('window.startLyricastNdiAudioCapture()', true);
    } finally {
      this.pendingAudioCaptures.delete(frame);
    }
  }

  public async sendAudio(contents: WebContents, pcm: unknown, sampleRate: unknown): Promise<void> {
    const session = [...this.activeStreams.values()].find(
      (stream) => stream.offscreenWindow.webContents === contents
    );
    if (!session?.active || !(pcm instanceof Float32Array) || pcm.length !== 2048 || sampleRate !== 48000) return;
    const channelStrideBytes = pcm.byteLength / 2;
    await session.sender.audio({
      sampleRate,
      channels: 2,
      samples: pcm.length / 2,
      channelStrideBytes,
      data: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength),
      fourCC: this.grandi.FourCC.FLTp,
    });
  }

  public stopAll(): void {
    Array.from(this.activeStreams.keys()).forEach((channelId) => {
      this.stopBroadcast(channelId);
    });
  }

  public async bootstrapAutostartStreams(channels: OutputChannelConfig[]): Promise<void> {
    if (!this.isNdiAvailable || !Array.isArray(channels)) return;

    for (const channel of channels) {
      if (channel.targetType === 'ndi' && channel.autoStart && channel.enabled) {
        // Autostart must never overwrite an output already opened by the operator.
        if (this.activeStreams.has(channel.id) || this.pendingStarts.has(channel.id)) continue;
        await this.startBroadcast(ndiStreamConfig(channel));
      }
    }
  }
}
