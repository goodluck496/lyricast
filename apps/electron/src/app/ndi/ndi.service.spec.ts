import { BrowserWindow } from 'electron';
import { NdiBroadcasterService } from './ndi.service';

jest.mock('../app', () => ({ __esModule: true, default: {
  getBaseUrl: () => 'http://localhost:4200',
  castingWindows: new Map(), castingWindowProcessIds: new Map(), openedWindowTypesByProcess: {},
} }));
jest.mock('grandi', () => ({ send: jest.fn(), version: () => 'test' }));
jest.mock('electron', () => {
  const { EventEmitter } = require('node:events');
  class Window extends EventEmitter {
    destroyed = false;
    webContents = {
      getProcessId: () => 1, setFrameRate: jest.fn(), on: jest.fn(), invalidate: jest.fn(),
      session: { setDisplayMediaRequestHandler: jest.fn() }, mainFrame: {},
      executeJavaScript: jest.fn().mockResolvedValue(undefined),
    };
    loadURL = jest.fn().mockResolvedValue(undefined);
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }
  return { BrowserWindow: jest.fn(() => new Window()) };
});

describe('NDI sender lifecycle', () => {
  const send = require('grandi').send;
  const config = { channelId: 'main', streamName: 'Test', role: 'main', fps: 30 } satisfies import('@lyri-cast/common-electron').NdiStreamConfig;
  let service: NdiBroadcasterService;
  let sender: { destroy: jest.Mock };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    sender = { destroy: jest.fn().mockResolvedValue(undefined) };
    send.mockResolvedValue(sender);
    service = new NdiBroadcasterService();
  });
  afterEach(async () => {
    await service.stopBroadcast('main');
    jest.useRealTimers();
  });

  it('reuses the running sender after an application reload and lets OPEN_PAGE change the route', async () => {
    expect(await service.startBroadcast(config)).toBe(true);
    expect(await service.startBroadcast({ ...config, castingPath: ['songs-feature', 'pixi', 'casting'] })).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(BrowserWindow).toHaveBeenCalledTimes(1);
    expect(sender.destroy).not.toHaveBeenCalled();
  });

  it('waits for the old sender to be released before creating a replacement', async () => {
    await service.startBroadcast(config);
    let release = () => {};
    sender.destroy.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    const replacement = service.startBroadcast({ ...config, fps: 60 });
    await Promise.resolve(); await Promise.resolve();
    expect(sender.destroy).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    release();
    expect(await replacement).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('coalesces concurrent requests for the same channel', async () => {
    const first = service.startBroadcast(config);
    const second = service.startBroadcast(config);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
