import { TestBed } from '@angular/core/testing';
import { AssetStorageService } from '@lyri-cast/form';
import { SerializedState } from '@lyri-cast/entities';
import { NativeMediaCastingService } from './native-media-casting.service';

jest.mock('@lyri-cast/form', () => ({ AssetStorageService: class {} }));

const state: SerializedState = {
  zoom: 1, aspectRatio: '16:9', nodes: [
    { id: 'video', type: 'video', url: 'file:///C:/clip.mp4', x: 20, y: 30,
      width: 640, height: 360, rotation: 0, alpha: 1 },
    { id: 'audio', type: 'shape', shape: 'rect', fill: 0, stroke: 0, lineWidth: 0,
      audioUrl: 'file:///C:/track.mp3', x: 0, y: 0, width: 640, height: 360, rotation: 0, alpha: 1 },
  ],
};

describe('NativeMediaCastingService', () => {
  beforeEach(() => {
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [NativeMediaCastingService,
      { provide: AssetStorageService, useValue: { getAssetObjectURL: jest.fn() } }] });
  });
  afterEach(() => jest.restoreAllMocks());

  it('controls only the current slide, pauses both players and releases them on slide change', async () => {
    const service = TestBed.inject(NativeMediaCastingService);
    const host = document.createElement('div');
    await service.attach(state, host, 'one', 0.5, 10, 20);
    const video = host.querySelector('video');
    const audio = host.querySelector('audio');
    expect(video?.style.left).toBe('20px');
    expect(audio).not.toBeNull();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    service.receive({ slideId: 'old', nodeId: 'audio', command: 'play' });
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    service.receive({ slideId: 'one', nodeId: 'audio', command: 'play' });
    expect(audio?.play).toHaveBeenCalledTimes(1);
    service.receive({ slideId: 'one', nodeId: 'video', command: 'forward' });
    expect(video?.currentTime).toBe(10);
    service.pauseAll();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledTimes(2);
    await service.attach({ ...state, nodes: [] }, host, 'two', 1, 0, 0);
    expect(host.children.length).toBe(0);
    expect(video?.hasAttribute('src')).toBe(false);
    expect(audio?.hasAttribute('src')).toBe(false);
    service.receive({ slideId: 'one', nodeId: 'audio', command: 'play' });
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it('does not attach an asset after the owning slide has been cleared', async () => {
    const assets = TestBed.inject(AssetStorageService);
    let resolveAsset: (url: string) => void = () => undefined;
    jest.spyOn(assets, 'getAssetObjectURL').mockImplementation(() => new Promise(resolve => { resolveAsset = resolve; }));
    const service = TestBed.inject(NativeMediaCastingService);
    const host = document.createElement('div');
    const pending = service.attach({ ...state, nodes: [{ ...state.nodes[0], type: 'video', assetId: 'asset' }] }, host, 'one', 1, 0, 0);
    service.clear();
    resolveAsset('svc://asset/asset');
    await pending;
    expect(host.children.length).toBe(0);
  });
  it('keeps Play while an audio asset is still loading in a slower NDI window', async () => {
    const service = TestBed.inject(NativeMediaCastingService);
    const assets = TestBed.inject(AssetStorageService);
    let resolveAsset: (url: string) => void = () => undefined;
    jest.spyOn(assets, 'getAssetObjectURL').mockImplementation(() => new Promise(resolve => { resolveAsset = resolve; }));
    const host = document.createElement('div');
    service.prepare('one');
    service.receive({ slideId: 'one', nodeId: 'audio', command: 'play' });
    const loading = service.attach({ ...state, nodes: [{ ...state.nodes[1], type: 'shape', shape: 'rect', fill: 0, stroke: 0, lineWidth: 0, audioAssetId: 'asset' }] }, host, 'one', 1, 0, 0);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    resolveAsset('svc://asset/audio');
    await loading;
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(host.querySelector('audio')?.getAttribute('src')).toBe('svc://asset/audio');
  });

  it('cancels queued playback on pause or stop instead of starting sound late', async () => {
    const service = TestBed.inject(NativeMediaCastingService);
    const host = document.createElement('div');
    service.prepare('one');
    service.receive({ slideId: 'one', nodeId: 'audio', command: 'play' });
    service.pauseAll();
    await service.attach(state, host, 'one', 1, 0, 0);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    service.prepare('one');
    service.receive({ slideId: 'one', nodeId: 'audio', command: 'play' });
    service.clear();
    await service.attach(state, host, 'two', 1, 0, 0);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it('reports an unplayable saved link to operator controls instead of silently failing', async () => {
    const service = TestBed.inject(NativeMediaCastingService);
    const error = jest.fn();
    service.errors$.subscribe(error);
    const host = document.createElement('div');
    await service.attach(state, host, 'one', 1, 0, 0);
    const audio = host.querySelector('audio');
    audio?.dispatchEvent(new Event('error'));
    expect(error).toHaveBeenCalledWith(expect.objectContaining({
      slideId: 'one', nodeId: 'audio', message: expect.stringContaining('Нужна прямая ссылка'),
    }));
    service.clear();
    error.mockClear();
    audio?.dispatchEvent(new Event('error'));
    expect(error).not.toHaveBeenCalled();
  });

});
