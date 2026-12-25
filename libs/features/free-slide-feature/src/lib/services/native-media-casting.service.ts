import { Subject } from 'rxjs';
import { mediaPlaybackErrorMessage } from '@lyri-cast/common-browser';
import { inject, Injectable } from '@angular/core';
import { SerializedState, Slide } from '@lyri-cast/entities';
import { AssetStorageService } from '@lyri-cast/form';
import { YoutubeCommand, youtubeNodes } from './youtube-casting.service';

export const MEDIA_CONTROL_EVENT = 'FREE_SLIDE_MEDIA_CONTROL';
export const MEDIA_ERROR_EVENT = 'FREE_SLIDE_MEDIA_ERROR';
export interface MediaPlaybackError { slideId: string; nodeId: string; message: string; }
export function isMediaPlaybackError(payload: unknown): payload is MediaPlaybackError {
  return typeof payload === 'object' && payload !== null
    && 'slideId' in payload && typeof payload.slideId === 'string'
    && 'nodeId' in payload && typeof payload.nodeId === 'string'
    && 'message' in payload && typeof payload.message === 'string';
}

export function slideMediaControls(slide: Slide): { id: string; label: string; youtube: boolean }[] {
  const controls = youtubeNodes(slide).map(node => ({ id: node.id, label: 'YouTube', youtube: true }));
  try {
    const data: SerializedState = JSON.parse(slide.content);
    for (const node of data.nodes ?? []) {
      if (node.type === 'video') controls.push({ id: node.id, label: 'Видео', youtube: false });
      if (node.type === 'shape' && (node.audioUrl || node.audioAssetId)) {
        controls.push({ id: node.id, label: 'Аудио', youtube: false });
      }
    }
  } catch { /* Empty or old slides have no media controls. */ }
  return controls;
}

@Injectable()
export class NativeMediaCastingService {
  private readonly assets = inject(AssetStorageService);
  private readonly errorSubject = new Subject<MediaPlaybackError>();
  readonly errors$ = this.errorSubject.asObservable();
  private readonly players = new Map<string, HTMLMediaElement>();
  private readonly pending = new Map<string, YoutubeCommand[]>();
  private generation = 0;
  private slideId = '';

  prepare(slideId: string): void {
    this.generation++;
    this.releasePlayers();
    if (this.slideId !== slideId) this.pending.clear();
    this.slideId = slideId;
  }

  async attach(data: SerializedState, host: HTMLElement, slideId: string,
    scale: number, x: number, y: number): Promise<void> {
    if (this.slideId !== slideId) this.prepare(slideId);
    this.releasePlayers();
    const generation = this.generation;
    for (const node of data.nodes) {
      const video = node.type === 'video';
      const audio = node.type === 'shape' && (node.audioUrl || node.audioAssetId);
      if (!video && !audio) continue;
      const assetId = node.type === 'video' ? node.assetId : node.type === 'shape' ? node.audioAssetId : undefined;
      const url = node.type === 'video' ? node.url : node.type === 'shape' ? node.audioUrl : undefined;
      const source = assetId ? await this.assets.getAssetObjectURL(assetId) : url;
      if (generation !== this.generation) return;
      if (!source) continue;
      const player = video ? document.createElement('video') : document.createElement('audio');
      player.addEventListener('error', () => {
        if (this.players.get(node.id) === player) this.reportPlayerError(node.id, player);
      });
      player.src = source;
      player.preload = 'metadata';
      player.autoplay = false;
      if (player instanceof HTMLVideoElement) {
        player.playsInline = true;
        Object.assign(player.style, {
          position: 'absolute', left: `${x + node.x * scale}px`, top: `${y + node.y * scale}px`,
          width: `${node.width * scale}px`, height: `${node.height * scale}px`,
          objectFit: 'contain', opacity: String(node.alpha ?? 1),
          transform: `rotate(${node.rotation}rad)`, transformOrigin: 'top left',
        });
      }
      host.appendChild(player);
      this.players.set(node.id, player);
      const pending = this.pending.get(node.id) ?? [];
      this.pending.delete(node.id);
      for (const command of pending) this.control(node.id, command);
    }
  }

  receive(payload: unknown): void {
    if (typeof payload !== 'object' || payload === null
      || !('slideId' in payload) || payload.slideId !== this.slideId
      || !('nodeId' in payload) || typeof payload.nodeId !== 'string'
      || !('command' in payload)) return;
    const command = payload.command;
    if (command === 'play' || command === 'pause' || command === 'back' || command === 'forward') {
      this.control(payload.nodeId, command);
    }
  }

  private control(id: string, command: YoutubeCommand): void {
    const player = this.players.get(id);
    if (!player) {
      const pending = this.pending.get(id) ?? [];
      pending.push(command);
      this.pending.set(id, pending);
      return;
    }
    if (command === 'play') {
      void player.play().catch(error => {
        if (this.players.get(id) !== player) return;
        console.warn('[Free Slide] Не удалось воспроизвести медиа', error);
        this.reportPlayerError(id, player);
      });
    } else if (command === 'pause') player.pause();
    else {
      const time = player.currentTime + (command === 'forward' ? 10 : -10);
      player.currentTime = Math.max(0, Number.isFinite(player.duration) ? Math.min(time, player.duration) : time);
    }
  }

  private reportPlayerError(nodeId: string, player: HTMLMediaElement): void {
    this.errorSubject.next({ slideId: this.slideId, nodeId,
      message: mediaPlaybackErrorMessage(player instanceof HTMLVideoElement ? 'video' : 'audio', player.error) });
  }

  pauseAll(): void {
    this.pending.clear();
    for (const player of this.players.values()) player.pause();
  }

  clear(): void {
    this.generation++;
    this.pending.clear();
    this.releasePlayers();
    this.slideId = '';
  }

  private releasePlayers(): void {
    for (const player of this.players.values()) {
      player.pause();
      player.removeAttribute('src');
      player.load();
      player.remove();
    }
    this.players.clear();
  }
}
