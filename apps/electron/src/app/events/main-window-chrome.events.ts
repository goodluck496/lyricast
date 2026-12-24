import { ipcMain, WebContents } from 'electron';
import { AppWindowTypes } from '@lyri-cast/common-electron';
import App from '../app';
import { ElectronActionEvents } from './events.types';

function mainWindowForSender(sender: WebContents) {
  const window = App.openedWindows[AppWindowTypes.MAIN];
  return window && !window.isDestroyed() && window.webContents === sender ? window : undefined;
}

export function registerMainWindowChromeEvents(): void {
  ipcMain.handle(ElectronActionEvents.GET_MAIN_WINDOW_CHROME, event => ({
    customControls: !!mainWindowForSender(event.sender) && !App.isDevelopmentMode(),
  }));
  ipcMain.on(ElectronActionEvents.MINIMIZE_MAIN_WINDOW, event => {
    mainWindowForSender(event.sender)?.minimize();
  });
  ipcMain.on(ElectronActionEvents.CLOSE_MAIN_WINDOW, event => {
    // Use close, so the normal main-window/casting shutdown flow runs.
    mainWindowForSender(event.sender)?.close();
  });
}
