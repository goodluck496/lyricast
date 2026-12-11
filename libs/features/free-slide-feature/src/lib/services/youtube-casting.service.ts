import { Injectable } from '@angular/core';
import { SerializedIframeNode, SerializedState, Slide } from '@lyri-cast/entities';

export const YOUTUBE_CONTROL_EVENT = 'FREE_SLIDE_YOUTUBE_CONTROL';
export type YoutubeCommand = 'play' | 'pause' | 'back' | 'forward';

interface YoutubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  destroy(): void;
}

interface YoutubeApi {
  Player: new (iframe: HTMLIFrameElement, options: {
    events: { onReady: () => void; onError: (event: { data: number }) => void };
  }) => YoutubePlayer;
}

declare global {
  interface Window {
    YT?: YoutubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loadingApi: Promise<YoutubeApi> | undefined;

function loadYoutubeApi(): Promise<YoutubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return loadingApi ??= new Promise<YoutubeApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    window.onYouTubeIframeAPIReady = () => {
      if (window.YT?.Player) resolve(window.YT);
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Не удалось загрузить API YouTube'));
    };
    document.head.appendChild(script);
  }).catch((error) => {
    loadingApi = undefined;
    throw error;
  });
}

export function youtubeEmbedUrl(rawUrl: string): URL | null {
  try {
    const url = new URL(rawUrl);
    const hosts = ['www.youtube.com', 'www.youtube-nocookie.com'];
    return url.protocol === 'https:' && hosts.includes(url.hostname)
      && url.pathname.startsWith('/embed/') ? url : null;
  } catch {
    return null;
  }
}

export function youtubeNodes(slide: Slide): SerializedIframeNode[] {
  try {
    const state: SerializedState = JSON.parse(slide.content || '{}');
    return state.nodes?.filter((node): node is SerializedIframeNode =>
      node.type === 'iframe' && youtubeEmbedUrl(node.url) !== null
    ) ?? [];
  } catch {
    return [];
  }
}

interface PlayerEntry {
  player?: YoutubePlayer;
  ready: boolean;
  pending: YoutubeCommand[];
}

@Injectable()
export class YoutubeCastingService {
  private readonly players = new Map<string, PlayerEntry>();

  attach(node: SerializedIframeNode, iframe: HTMLIFrameElement): void {
    const url = youtubeEmbedUrl(node.url);
    if (!url) {
      iframe.src = node.url;
      return;
    }

    url.searchParams.set('enablejsapi', '1');
    url.searchParams.set('origin', window.location.origin);
    iframe.allow = 'autoplay; encrypted-media';
    iframe.src = url.href;
    const entry: PlayerEntry = { ready: false, pending: [] };
    this.players.set(node.id, entry);
    void loadYoutubeApi().then((api) => {
      if (!iframe.isConnected || this.players.get(node.id) !== entry) return;
      entry.player = new api.Player(iframe, {
        events: {
          onReady: () => {
            entry.ready = true;
            for (const command of entry.pending.splice(0)) this.control(node.id, command);
          },
          onError: ({ data }) => console.warn('[Free Slide] Ошибка плеера YouTube', data),
        },
      });
    }).catch((error) => console.error('[Free Slide] YouTube', error));
  }

  receive(payload: unknown, slideId: string): void {
    if (typeof payload !== 'object' || payload === null
      || !('slideId' in payload) || payload.slideId !== slideId
      || !('nodeId' in payload) || typeof payload.nodeId !== 'string'
      || !('command' in payload)) return;
    const command = payload.command;
    if (command === 'play' || command === 'pause' || command === 'back' || command === 'forward') {
      this.control(payload.nodeId, command);
    }
  }

  pauseAll(): void {
    for (const entry of this.players.values()) {
      entry.pending.length = 0;
      if (entry.ready) entry.player?.pauseVideo();
    }
  }

  clear(): void {
    for (const entry of this.players.values()) entry.player?.destroy();
    this.players.clear();
  }

  private control(nodeId: string, command: YoutubeCommand): void {
    const entry = this.players.get(nodeId);
    if (!entry) return;
    if (!entry.ready || !entry.player) {
      entry.pending.push(command);
      return;
    }
    const player = entry.player;
    if (command === 'play') player.playVideo();
    else if (command === 'pause') player.pauseVideo();
    else {
      const time = player.getCurrentTime() + (command === 'forward' ? 10 : -10);
      const duration = player.getDuration();
      player.seekTo(Math.max(0, duration > 0 ? Math.min(time, duration) : time), true);
    }
  }
}
