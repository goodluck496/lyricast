import { TestBed } from '@angular/core/testing';
import { ShapeNode } from '../nodes';
import { AssetStorageService } from './asset-storage.service';
import { CommandBusService } from './command-bus.service';
import { EditorStore } from './editor-store.service';
import { HistoryService } from './history.service';
import { LocalMediaService } from './local-media.service';

jest.mock('../nodes', () => ({ ShapeNode: class {} }));

describe('LocalMediaService block audio', () => {
  it('preserves the background and makes audio edits observable through undo/redo', async () => {
    const assets = { saveAsset: jest.fn().mockResolvedValue('audio-asset'), getAssetObjectURL: jest.fn().mockResolvedValue('svc://assets/audio-asset') };
    let block: ShapeNode;
    TestBed.configureTestingModule({ providers: [LocalMediaService, HistoryService,
      { provide: AssetStorageService, useValue: assets },
      { provide: CommandBusService, useValue: { emit: jest.fn() } },
      { provide: EditorStore, useValue: { snapshot: <T>(project: (state: { nodes: Record<string, { ref: ShapeNode }>; selectedIds: string[] }) => T) => project({ nodes: { block: { ref: block } }, selectedIds: ['block'] }) } },
    ] });
    block = new ShapeNode('rect', TestBed.inject(AssetStorageService));
    block.fill = 0x123456;
    const history = TestBed.inject(HistoryService);
    const changed = jest.fn();
    history.commandExecuted$.subscribe(changed);
    const service = TestBed.inject(LocalMediaService);
    expect(await service.add('audio', 'C:\\Медиа\\фон.mp3')).toBe(true);
    expect(block.audioUrl).toBe('file:///C:/%D0%9C%D0%B5%D0%B4%D0%B8%D0%B0/%D1%84%D0%BE%D0%BD.mp3');
    expect(block.fill).toBe(0x123456);
    history.undo();
    expect(block.audioUrl).toBeUndefined();
    history.redo();
    expect(block.audioUrl).toBeDefined();
    expect(changed).toHaveBeenCalledTimes(3);
  });
});
