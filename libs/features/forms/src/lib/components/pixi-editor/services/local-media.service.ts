import { validateAudioSource } from '@lyri-cast/common-browser';
import { inject, Injectable, signal } from '@angular/core';
import { AssetStorageService } from './asset-storage.service';
import { CommandBusService } from './command-bus.service';
import { EditorStore } from './editor-store.service';
import { HistoryService } from './history.service';
import { ShapeNode } from '../nodes';
import { normalizeMediaUrl } from '../utils/media-url';

@Injectable()
export class LocalMediaService {
  private readonly assets = inject(AssetStorageService);
  private readonly bus = inject(CommandBusService);
  private readonly store = inject(EditorStore);
  private readonly history = inject(HistoryService);
  readonly error = signal('');
  readonly busy = signal(false);

  async add(kind: 'audio' | 'video', source: string | File): Promise<boolean> {
    this.error.set('');
    this.busy.set(true);
    // Capture the destination before awaiting upload: selection may change meanwhile.
    const selected = this.store.snapshot(s => s.nodes[s.selectedIds[0]]?.ref);
    try {
      let url: string;
      let assetId: string | undefined;
      if (source instanceof File) {
        assetId = await this.assets.saveAsset(source, source.type);
        const assetUrl = await this.assets.getAssetObjectURL(assetId);
        if (!assetUrl) throw new Error('Не удалось открыть загруженный файл');
        url = assetUrl;
      } else {
        url = normalizeMediaUrl(source);
        if (kind === 'audio' && /^https?:/.test(url)) await validateAudioSource(url);
      }
      if (kind === 'video') {
        this.bus.emit({ t: 'ADD_VIDEO', url: assetId ? undefined : url, assetId });
      } else if (selected instanceof ShapeNode) {
        const previous = selected.audioUrl;
        const previousAsset = selected.audioAssetId;
        this.history.execute({
          type: 'SET_BLOCK_AUDIO',
          execute: () => { selected.audioUrl = url; selected.audioAssetId = assetId; },
          undo: () => { selected.audioUrl = previous; selected.audioAssetId = previousAsset; },
        });
      } else {
        this.bus.emit({ t: 'ADD_SHAPE', shape: 'rect', x: 0, y: 0,
          options: { width: 640, height: 360, fill: 0x202020, audioUrl: url, audioAssetId: assetId } });
      }
      return true;
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Не удалось добавить медиа');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  removeAudio(): void {
    const node = this.store.snapshot(s => s.nodes[s.selectedIds[0]]?.ref);
    if (!(node instanceof ShapeNode)) return;
    const url = node.audioUrl;
    const assetId = node.audioAssetId;
    this.history.execute({ type: 'REMOVE_BLOCK_AUDIO',
      execute: () => { node.audioUrl = undefined; node.audioAssetId = undefined; },
      undo: () => { node.audioUrl = url; node.audioAssetId = assetId; },
    });
  }
}
