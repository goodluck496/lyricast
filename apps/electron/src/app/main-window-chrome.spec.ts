import { configureMainWindowChrome } from './main-window-chrome';

describe('Production main window chrome', () => {
  function windowStub() {
    const listeners = new Map<string, () => void>();
    return {
      listeners,
      isDestroyed: jest.fn(() => false),
      isMinimized: jest.fn(() => false),
      isMaximized: jest.fn(() => false),
      maximize: jest.fn(), removeMenu: jest.fn(),
      setResizable: jest.fn(), setMovable: jest.fn(), setFullScreenable: jest.fn(),
      on: (event: 'restore' | 'unmaximize', listener: () => void) => listeners.set(event, listener),
    };
  }

  it('maximizes before locking size and removes native menu/move/fullscreen controls', () => {
    const window = windowStub();
    configureMainWindowChrome(window);
    expect(window.maximize).toHaveBeenCalledTimes(1);
    expect(window.setResizable).toHaveBeenNthCalledWith(1, true);
    expect(window.maximize.mock.invocationCallOrder[0]).toBeLessThan(window.setResizable.mock.invocationCallOrder[1]);
    expect(window.removeMenu).toHaveBeenCalledTimes(1);
    expect(window.setResizable).toHaveBeenCalledWith(false);
    expect(window.setMovable).toHaveBeenCalledWith(false);
    expect(window.setFullScreenable).toHaveBeenCalledWith(false);
  });

  it('returns to maximized state when restored or unmaximized', () => {
    const window = windowStub();
    configureMainWindowChrome(window);
    window.listeners.get('restore')?.();
    window.listeners.get('unmaximize')?.();
    expect(window.maximize).toHaveBeenCalledTimes(3);
    window.isMaximized.mockReturnValue(true);
    window.listeners.get('restore')?.();
    expect(window.maximize).toHaveBeenCalledTimes(3);
  });

  it('allows minimizing and does not touch a destroyed window', () => {
    const window = windowStub();
    configureMainWindowChrome(window);
    window.isMinimized.mockReturnValue(true);
    window.listeners.get('unmaximize')?.();
    window.isMinimized.mockReturnValue(false);
    window.isDestroyed.mockReturnValue(true);
    window.listeners.get('restore')?.();
    expect(window.maximize).toHaveBeenCalledTimes(1);
  });
});
