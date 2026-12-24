import { AppWindowTypes } from '@lyri-cast/common-electron';
import App from '../app';
import { ElectronActionEvents } from './events.types';
import { registerMainWindowChromeEvents } from './main-window-chrome.events';

type Listener = (event: { sender: unknown }) => unknown;
const mockListeners = new Map<string, Listener>();
jest.mock('electron', () => ({ ipcMain: {
  on: (name: string, listener: Listener) => mockListeners.set(name, listener),
  handle: (name: string, listener: Listener) => mockListeners.set(name, listener),
} }));
jest.mock('../app', () => ({ __esModule: true, default: {
  openedWindows: {}, isDevelopmentMode: jest.fn(() => false),
} }));

describe('Main window chrome IPC', () => {
  const window = { webContents: {}, isDestroyed: jest.fn(() => false), minimize: jest.fn(), close: jest.fn() };
  beforeEach(() => {
    jest.clearAllMocks();
    mockListeners.clear();
    window.isDestroyed.mockReturnValue(false);
    jest.mocked(App.isDevelopmentMode).mockReturnValue(false);
    Object.assign(App.openedWindows, { [AppWindowTypes.MAIN]: window });
    registerMainWindowChromeEvents();
  });

  it('exposes custom controls only to the production main renderer', () => {
    const handler = mockListeners.get(ElectronActionEvents.GET_MAIN_WINDOW_CHROME);
    expect(handler?.({ sender: window.webContents })).toEqual({ customControls: true });
    expect(handler?.({ sender: {} })).toEqual({ customControls: false });
    jest.mocked(App.isDevelopmentMode).mockReturnValue(true);
    expect(handler?.({ sender: window.webContents })).toEqual({ customControls: false });
  });

  it('minimizes and closes the main window through its normal close event', () => {
    mockListeners.get(ElectronActionEvents.MINIMIZE_MAIN_WINDOW)?.({ sender: window.webContents });
    mockListeners.get(ElectronActionEvents.CLOSE_MAIN_WINDOW)?.({ sender: window.webContents });
    expect(window.minimize).toHaveBeenCalledTimes(1);
    expect(window.close).toHaveBeenCalledTimes(1);
  });

  it('rejects commands from other renderers and ignores destroyed windows', () => {
    for (const sender of [{}, window.webContents]) {
      if (sender === window.webContents) window.isDestroyed.mockReturnValue(true);
      mockListeners.get(ElectronActionEvents.MINIMIZE_MAIN_WINDOW)?.({ sender });
      mockListeners.get(ElectronActionEvents.CLOSE_MAIN_WINDOW)?.({ sender });
    }
    expect(window.minimize).not.toHaveBeenCalled();
    expect(window.close).not.toHaveBeenCalled();
  });
});
