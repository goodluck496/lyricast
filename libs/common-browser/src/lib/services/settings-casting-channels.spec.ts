import { TestBed } from '@angular/core/testing';
import { AppDisplay, AppWindowTypes, OutputChannelConfig, OpenWindowArgs } from '@lyri-cast/common-electron';
import { SettingsService } from './settings.service';
import { WindowService } from './window.service';

function display(id: number, x: number, primary = false): AppDisplay {
  return { id, bounds: { x, y: 0, width: 1920, height: 1080 }, primary,
    workArea: { x, y: 0, width: 1920, height: 1040 }, size: { width: 1920, height: 1080 },
    workAreaSize: { width: 1920, height: 1040 }, scaleFactor: 1, rotation: 0,
    internal: primary, touchSupport: 'unknown', accelerometerSupport: 'unknown',
    colorSpace: '', colorDepth: 24, depthPerComponent: 8, displayFrequency: 60,
    monochrome: false, label: String(id), detected: true, nativeOrigin: { x, y: 0 }, maximumCursorSize: { width: 64, height: 64 } };
}

describe('Casting output channel routing', () => {
  let connected: AppDisplay[];
  let channels: OutputChannelConfig[];
  let changed: () => void;
  const openWindow = jest.fn<Promise<number>, [OpenWindowArgs]>().mockResolvedValue(123);
  const startNdiBroadcast = jest.fn().mockResolvedValue(true);
  const send = jest.fn();
  beforeEach(() => {
    localStorage.clear(); jest.clearAllMocks();
    connected = [display(10, 0, true)];
    channels = [
      { id: 'main', name: 'Main', role: 'main', enabled: true, autoStart: false, targetType: 'display', displayId: 20 },
      { id: 'stage', name: 'Stage', role: 'stage', enabled: true, autoStart: false, targetType: 'display', displayId: 30 },
      { id: 'bible-secondary', name: 'Bible', role: 'secondary_bible', enabled: true, autoStart: false, targetType: 'display', displayId: 30 },
    ];
    TestBed.configureTestingModule({ providers: [{ provide: WindowService, useValue: { electronContext: {
      getDisplays: async () => connected,
      onDisplaysChanged: (callback: () => void) => { changed = callback; return () => {}; },
      loadUserSettings: async () => ({ outputChannels: channels }),
      saveUserSettings: async () => {}, openWindow, startNdiBroadcast, send,
    } } }] });
  });

  it('restores disconnected assignments with explicit roles after hot plug, without restart', async () => {
    const settings = TestBed.inject(SettingsService);
    await settings.init();
    await settings.openActiveCastingWindows({ featurePath: ['bible-feature', 'casting'] });
    expect(openWindow).not.toHaveBeenCalled();
    connected = [display(10, 0, true), display(20, 1920), display(30, -1920)];
    changed();
    await settings.openActiveCastingWindows({ featurePath: ['bible-feature', 'casting'] });
    expect(openWindow).toHaveBeenCalledTimes(3);
    expect(openWindow).toHaveBeenCalledWith(expect.objectContaining({ channelId: 'bible-secondary', center: false,
      display: connected[2], initialPage: { path: ['bible-feature', 'casting'], queryParams: { channelId: 'bible-secondary', role: 'secondary_bible' } } }));
    expect(openWindow).toHaveBeenCalledWith(expect.objectContaining({ channelId: 'stage',
      initialPage: { path: ['bible-feature', 'casting'], queryParams: { channelId: 'stage', role: 'secondary_bible' } } }));
    expect(send).not.toHaveBeenCalled();
  });

  it.each([20, 30])('opens stage independently on monitor %s and does not replace its route with the song', async stageDisplayId => {
    channels = channels.filter(channel => channel.id !== 'bible-secondary');
    channels[1].displayId = stageDisplayId;
    connected = [display(10, 0, true), display(20, 1920), display(30, -1920)];
    const onMainWindowProcId = jest.fn();
    await TestBed.inject(SettingsService).openActiveCastingWindows({ featurePath: ['songs-feature', 'pixi', 'casting'], onMainWindowProcId });
    expect(openWindow).toHaveBeenCalledWith(expect.objectContaining({ channelId: 'stage', type: AppWindowTypes.CASTING,
      display: connected.find(item => item.id === stageDisplayId),
      initialPage: { path: ['stage-display'], queryParams: { channelId: 'stage' } } }));
    expect(onMainWindowProcId).toHaveBeenCalledWith(123);
    expect(send).not.toHaveBeenCalled();
  });

  it('starts NDI stage together with the physical song output', async () => {
    channels = channels.filter(channel => channel.id !== 'bible-secondary');
    channels[1].targetType = 'ndi';
    connected.push(display(20, 1920));
    await TestBed.inject(SettingsService).openActiveCastingWindows({ featurePath: ['songs-feature', 'casting'] });
    expect(openWindow).toHaveBeenCalledTimes(1);
    expect(startNdiBroadcast).toHaveBeenCalledWith(expect.objectContaining({ channelId: 'stage', role: 'stage' }));
    expect(send).not.toHaveBeenCalled();
  });

  it('navigates a reused main NDI output without broadcasting OPEN_PAGE to stage', async () => {
    channels = channels.filter(channel => channel.id !== 'bible-secondary');
    channels[0].targetType = 'ndi';
    connected.push(display(30, -1920));
    const settings = TestBed.inject(SettingsService);
    await settings.openActiveCastingWindows({ featurePath: ['bible-feature', 'casting'] });
    await settings.openActiveCastingWindows({ featurePath: ['songs-feature', 'casting'] });
    expect(send).toHaveBeenLastCalledWith({ event: 'OPEN_PAGE',
      payload: { path: ['songs-feature', 'casting'] }, targetChannelId: 'main' });
    expect(send.mock.calls.every(([event]) => event.targetChannelId === 'main')).toBe(true);
    expect(openWindow).toHaveBeenLastCalledWith(expect.objectContaining({ channelId: 'stage',
      initialPage: { path: ['stage-display'], queryParams: { channelId: 'stage' } } }));
  });
});
