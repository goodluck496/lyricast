import type { BrowserWindow } from 'electron';

type MainWindowChromeHost = Pick<BrowserWindow,
  'isDestroyed' | 'isMinimized' | 'isMaximized' | 'maximize' | 'removeMenu'
  | 'setResizable' | 'setMovable' | 'setFullScreenable'> & {
    on(event: 'restore' | 'unmaximize', listener: () => void): unknown;
  };

export function configureMainWindowChrome(window: MainWindowChromeHost): void {
  const maximize = () => {
    if (window.isDestroyed() || window.isMinimized()) return;
    if (!window.isMaximized()) {
      // Keep the native resize style while requesting maximize on Windows.
      window.setResizable(true);
      window.maximize();
    }
    window.setResizable(false);
  };
  window.removeMenu();
  maximize();
  window.setMovable(false);
  window.setFullScreenable(false);
  window.on('restore', maximize);
  window.on('unmaximize', maximize);
}
