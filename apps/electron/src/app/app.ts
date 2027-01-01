import {
  app,
  BrowserWindow,
  BrowserWindowConstructorOptions,
  dialog,
  screen,
  session,
  shell,
} from 'electron';
import { rendererAppName, rendererAppPort } from './constants';
import { environment } from '../environments/environment';
import { join } from 'path';
import { APP_COMMON_ACTIONS, AppWindowTypes } from '@lyri-cast/common-electron';
import * as process from 'node:process';
import { ElectronAppEvents, ElectronCommonEvents } from './events/events.types';
import {
  debounceTime,
  distinctUntilChanged,
  fromEvent,
  Subscription,
} from 'rxjs';
import { WorkersRegistry } from '@lyri-cast/worker-kit';
import { WORKER_SPECS } from './workers.config';
import { registerSvcProtocol } from './api/svc.protocol';
import { startFileServer } from './server';
import * as http from 'http';
import { runDatabaseMigrations } from './migrations';
import { configureAppPathsEnv } from './paths';
import { ensureBiblesUnpacked } from './bibles-assets';
import { migrateUserDataFromOldLocations } from './user-data-migration';
import * as fs from 'fs';
import { NdiBroadcasterService } from './ndi/ndi.service';
import { configureMainWindowChrome } from './main-window-chrome';
import { reportFatalStartupError } from './startup-error';

export const DEFAULT_WEB_PREF = {
  contextIsolation: true,
  nodeIntegration: true,
  backgroundThrottling: false,
  preload: join(__dirname, 'main.preload.js'),
};

export default class App {
  // Keep a global reference of the window object, if you don't, the window will
  // be closed automatically when the JavaScript object is garbage collected.

  static application: Electron.App;
  static BrowserWindow: typeof BrowserWindow;
  static workers: WorkersRegistry;
  static fileServer: http.Server | null = null;
  static fileServerPort: number | null = null;

  static openedWindows: Partial<
    Record<AppWindowTypes, Electron.BrowserWindow>
  > = {};

  static castingWindows = new Map<string, Electron.BrowserWindow>();
  static castingWindowProcessIds = new Map<number, string>();

  static openedWindowTypesByProcess: Record<number, AppWindowTypes> = {};

  public static closeCastingWindow(channelId: string) {
    const win = App.castingWindows.get(channelId);
    if (win) {
      if (!win.isDestroyed()) {
        win.destroy();
      }
      App.castingWindows.delete(channelId);
    }
    if (App.castingWindows.size === 0) {
      App.openedWindows[AppWindowTypes.CASTING] = null;
    }
  }

  public static closeAllCastingWindows() {
    App.castingWindows.forEach((win) => {
      if (win && !win.isDestroyed()) {
        win.destroy();
      }
    });
    App.castingWindows.clear();
    App.castingWindowProcessIds.clear();
    App.openedWindows[AppWindowTypes.CASTING] = null;
  }

  public static isDevelopmentMode() {
    const isEnvironmentSet: boolean = 'ELECTRON_IS_DEV' in process.env;
    const getFromEnvironment: boolean =
      parseInt(process.env.ELECTRON_IS_DEV, 10) === 1;

    return isEnvironmentSet ? getFromEnvironment : !environment.production;
  }

  public static onClose(type: AppWindowTypes, channelId?: string) {
    if (type === AppWindowTypes.CASTING) {
      if (channelId) {
        App.closeCastingWindow(channelId);
      } else {
        App.closeAllCastingWindows();
      }
      return;
    }

    const openedWin = App.openedWindows[type];

    if (openedWin) {
      if (openedWin.isDestroyed()) {
        return;
      }
      openedWin.destroy();
    }

    App.openedWindows[type] = null;
  }

  public static createWindow(
    type: AppWindowTypes,
    options: BrowserWindowConstructorOptions,
    channelId?: string
  ): BrowserWindow {
    const win = new BrowserWindow(type === AppWindowTypes.CASTING ? {
      ...options,
      webPreferences: {
        ...options.webPreferences,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        autoplayPolicy: 'no-user-gesture-required',
      },
    } : options);
    const processId = win.webContents.getProcessId();

    if (type === AppWindowTypes.CASTING) {
      const actualChannelId = channelId || 'main';
      App.castingWindows.set(actualChannelId, win);
      App.castingWindowProcessIds.set(processId, actualChannelId);
      if (!App.openedWindows[AppWindowTypes.CASTING] || actualChannelId === 'main') {
        App.openedWindows[AppWindowTypes.CASTING] = win;
      }
    } else {
      App.openedWindows[type] = win;
    }

    App.openedWindowTypesByProcess[processId] = type;

    const subs: Subscription[] = [];

    win.on(ElectronAppEvents.CLOSE, () => {
      if (type !== AppWindowTypes.MAIN) {
        const associatedChannelId = App.castingWindowProcessIds.get(processId);
        if (associatedChannelId) {
          App.castingWindows.delete(associatedChannelId);
          App.castingWindowProcessIds.delete(processId);
          if (App.castingWindows.size === 0) {
            App.openedWindows[AppWindowTypes.CASTING] = null;
          }
        }
        if (App.openedWindows[AppWindowTypes.MAIN] && !App.openedWindows[AppWindowTypes.MAIN].isDestroyed()) {
          App.openedWindows[AppWindowTypes.MAIN].webContents.send(
            ElectronCommonEvents.RECEIVE,
            JSON.stringify({
              event: APP_COMMON_ACTIONS.closeWindow,
              payload: { processId, channelId: associatedChannelId },
            })
          );
        }
      } else {
        App.closeAllCastingWindows();
      }
    });

    win.on(ElectronAppEvents.CLOSED, () => {
      if (type === AppWindowTypes.MAIN) {
        App.openedWindows[type] = null;
      }
      subs.forEach((sub) => sub.unsubscribe());
    });

    subs.push(
      fromEvent(win, 'move')
        .pipe(debounceTime(200), distinctUntilChanged())
        .subscribe(() => {
          const winBounds = win.getBounds();
          const display = screen.getDisplayMatching(winBounds);
          console.log('Окно теперь на дисплее: ', display.id);
        })
    );

    return win;
  }

  public static getBaseUrl(): string {
    if (App.fileServerPort) {
      return `http://localhost:${App.fileServerPort}`;
    }
    if (!App.application.isPackaged) {
      return `http://localhost:${rendererAppPort}`;
    }
    return `http://localhost:${App.fileServerPort}`;
  }

  public static loadWindow(windowType: AppWindowTypes, channelId?: string, initialPage?: { path: string[]; queryParams?: Record<string, string> }) {
    // load the index.html of the app.
    const urlObject = new URL(App.getBaseUrl());
    if (initialPage) {
      urlObject.pathname = '/' + initialPage.path.map(encodeURIComponent).join('/');
      for (const [key, value] of Object.entries(initialPage.queryParams ?? {})) {
        urlObject.searchParams.set(key, value);
      }
    }

    let openedWindow: Electron.BrowserWindow | null | undefined = null;
    if (windowType === AppWindowTypes.CASTING) {
      openedWindow = channelId ? App.castingWindows.get(channelId) : App.openedWindows[AppWindowTypes.CASTING];
    } else {
      openedWindow = App.openedWindows[windowType];
    }

    if (!openedWindow) {
      return;
    }

    openedWindow.loadURL(urlObject.href).then(() => {
      if (
        windowType === AppWindowTypes.MAIN &&
        !App.application.isPackaged &&
        process.env.LYRICAST_E2E !== '1'
      ) {
        App.BrowserWindow.getAllWindows()[0].webContents.openDevTools();
      }
    });

    openedWindow.once(ElectronAppEvents.READY_TO_SHOW, () => {
      if (windowType === AppWindowTypes.MAIN) {
        openedWindow.focus();
      } else {
        /**
         * КОСТЫЛЬ
         * почему-то только интервально вызывая App.openedWindows.MAIN.focus();
         * ГЛАВНОЕ окно все таки получает фокус после открытия ДОПОЛНИТЕЛЬНОГО окна
         */
        let inFocus = false;
        const int = setInterval(() => {
          if (inFocus) {
            return;
          }

          if (!openedWindow || openedWindow.isDestroyed()) {
            return;
          }

          //удалить
          // openedWindow.setFullScreen(true);

          App.application.focus({ steal: true });
          //удалить
          // App.openedWindows.MAIN.show();
          App.openedWindows.MAIN.focus();

          if (!App.application.isPackaged && process.env.LYRICAST_E2E !== '1') {
            // открываем devTools для отладки//
            App.BrowserWindow.getAllWindows()[0].webContents.openDevTools();
          }

          if (App.openedWindows.MAIN.isFocused()) {
            inFocus = true;
            clearInterval(int);
          }
        }, 500);
        openedWindow.once(ElectronAppEvents.CLOSED, () => {
          clearInterval(int); // гарантированно отпишемся
        });
      }
    });
  }

  static main(app: Electron.App, browserWindow: typeof BrowserWindow) {
    // we pass the Electron.App object and the
    // Electron.BrowserWindow into this function
    // so this class has no dependencies. This
    // makes the code easier to write tests for

    App.BrowserWindow = browserWindow;
    App.application = app;

    App.application.on(
      ElectronAppEvents.WINDOW_ALL_CLOSED,
      App.onWindowAllClosed
    ); // Quit when all windows are closed.
    App.application.on('before-quit', () => {
      NdiBroadcasterService.getInstance().stopAll();
      if (App.workers) {
        App.workers.disposeAll();
      }
      if (App.fileServer) {
        App.fileServer.close();
      }
    });

    App.application.on(ElectronAppEvents.READY, App.onReady); // App is ready to load data
    App.application.on(ElectronAppEvents.ACTIVATE, App.onActivate); // App is activated
  }

  private static onWindowAllClosed() {
    if (process.platform !== 'darwin') {
      App.application.quit();
    }
  }

  private static onRedirect(event: any, url: string) {
    if (url !== App.openedWindows[AppWindowTypes.MAIN].webContents.getURL()) {
      // this is a normal external redirect, open it in a new browser window
      event.preventDefault();
      shell.openExternal(url);
    }
  }

  private static async onReady() {
    const safeUserDataPath = (() => {
      try {
        return app.getPath('userData');
      } catch {
        return undefined;
      }
    })();

    try {
      // Configure all important paths and environment variables in one place
      configureAppPathsEnv();
      // console.log('process.env', process.env);

      // Гарантируем наличие распакованных переводов Библии в user-assets
      await ensureBiblesUnpacked();

      // One-time migration from old resources-based locations to userData
      await migrateUserDataFromOldLocations();

      await runDatabaseMigrations();

      const shouldStartFileServer =
        App.application.isPackaged ||
        process.env.LYRICAST_SERVE_STATIC === '1' ||
        process.env.LYRICAST_E2E === '1';

      if (shouldStartFileServer) {
        try {
          const { server, port } = await startFileServer();
          App.fileServer = server;
          App.fileServerPort = port;
        } catch (e) {
          reportFatalStartupError({
            title: 'LyriCast — ошибка запуска',
            summary: 'Не удалось запустить локальный файловый сервер.',
            error: e,
            userDataPath: safeUserDataPath,
            showErrorBox: (title, content) => dialog.showErrorBox(title, content),
          });
          App.application.exit(1);
          return;
        }
      }

      // Clear YouTube cookies as a potential fix for embed errors
      const clearYouTubeCookies = async () => {
        const youtubeDomains = [
          'https://youtube.com',
          'https://www.youtube-nocookie.com',
        ];
        const ses = session.defaultSession;

        for (const domain of youtubeDomains) {
          try {
            const cookies = await ses.cookies.get({ url: domain });
            for (const cookie of cookies) {
              await ses.cookies.remove(domain, cookie.name);
            }
            console.log(
              `[CookieClear] Cleared ${cookies.length} cookies for ${domain}`
            );
          } catch (error) {
            console.error(
              `[CookieClear] Failed to clear cookies for ${domain}`,
              error
            );
          }
        }
      };
      await clearYouTubeCookies();

      const isDev = !app.isPackaged;
      const isE2E = process.env.LYRICAST_E2E === '1';

      const defaultTimeout = isE2E ? 15000 : 30000;
      const workersReadyTimeout = process.env.WORKERS_READY_TIMEOUT_MS
        ? parseInt(process.env.WORKERS_READY_TIMEOUT_MS, 10)
        : defaultTimeout;

      try {
        App.workers = new WorkersRegistry(
          WORKER_SPECS.map((spec) => ({
            ...spec,
            devWatch: isDev && !isE2E,
          }))
        );
        registerSvcProtocol(App.workers);
        await App.workers.waitAllReady(workersReadyTimeout);
        console.log('workers are ready!!!');
      } catch (error) {
        reportFatalStartupError({
          title: 'LyriCast — ошибка запуска',
          summary: `LYRICAST_WORKERS_START_FAILED Не удалось запустить воркеры Electron (таймаут ${workersReadyTimeout} мс).`,
          error,
          userDataPath: safeUserDataPath,
          showErrorBox: (title, content) => dialog.showErrorBox(title, content),
        });
        App.workers?.disposeAll();
        App.fileServer?.close();
        App.application.exit(1);
        return;
      }

      // This method will be called when Electron has finished
      // initialization and is ready to create browser windows.
      // Some APIs can only be used after this event occurs.
      if (rendererAppName) {
        App.initMainWindow();
        App.loadWindow(AppWindowTypes.MAIN);

        // Autostart configured NDI streams
        setTimeout(async () => {
          try {
            const settingsFile = join(app.getPath('userData'), 'settings.json');
            if (fs.existsSync(settingsFile)) {
              const raw = await fs.promises.readFile(settingsFile, 'utf-8');
              const parsed = JSON.parse(raw);
              const channels = parsed?.outputChannels ?? parsed?.channels;
              if (Array.isArray(channels)) {
                await NdiBroadcasterService.getInstance().bootstrapAutostartStreams(
                  channels
                );
              }
            }
          } catch (e) {
            console.warn('[NDI] Failed to bootstrap autostart streams', e);
          }
        }, 1500);
      }

      // (опционально) лог/метрики
      App.workers.on('worker:ready', (e) => console.log('[worker-ready]', e));
      App.workers.on('worker:reready', (e) => console.log('[worker-reready]', e));
      App.workers.on('worker:exit', (e) => console.warn('[worker-exit]', e));
      App.workers.on('worker:error', (e) => console.error('[worker-error]', e));
      App.workers.on('worker:event', (e) => console.log('[worker-event]', e));
    } catch (error) {
      reportFatalStartupError({
        title: 'LyriCast — критическая ошибка запуска',
        summary: 'Произошла непредвиденная ошибка при инициализации приложения.',
        error,
        userDataPath: safeUserDataPath,
        showErrorBox: (title, content) => dialog.showErrorBox(title, content),
      });
      App.workers?.disposeAll();
      App.fileServer?.close();
      App.application.exit(1);
    }
  }

  private static onActivate() {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (App.openedWindows[AppWindowTypes.MAIN] === null) {
      App.onReady();
    }
  }

  private static initMainWindow() {
    const workAreaSize = screen.getPrimaryDisplay().workAreaSize;
    const width = Math.max(1280, workAreaSize.width || 1280);
    const height = Math.max(720, workAreaSize.height || 720);

    const windowType = AppWindowTypes.MAIN;
    const customChrome = !App.isDevelopmentMode();
    App.createWindow(windowType, {
      width: width,
      height: height,
      show: false,
      frame: !customChrome,
      icon: join(
        __dirname,
        '..',
        '..',
        '..',
        'assets',
        'build',
        'icons',
        'lyriicon.ico'
      ),
      fullscreen: false,
      backgroundMaterial: 'none',
      backgroundColor: '#000',
      webPreferences: {
        ...DEFAULT_WEB_PREF,
      },
    });

    // Set a Content Security Policy
    App.openedWindows[
      windowType
    ].webContents.session.webRequest.onHeadersReceived((details, callback) => {
      const isAppResponse = (() => {
        try {
          const url = new URL(details.url);
          const allowedPorts = [
            rendererAppPort.toString(),
            App.fileServerPort?.toString(),
          ].filter((port): port is string => Boolean(port));

          return url.hostname === 'localhost' && allowedPorts.includes(url.port);
        } catch {
          return false;
        }
      })();

      if (!isAppResponse) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }

      const isCastingWindow = [...App.castingWindows.values()].some(
        (window) => !window.isDestroyed() && window.webContents.id === details.webContentsId
      );
      const playerScript = isCastingWindow ? ' https://www.youtube.com' : '';
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            `script-src 'self' 'unsafe-eval' 'unsafe-inline'${playerScript}; worker-src 'self' blob:; frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com https://player.vimeo.com;`,
          ],
        },
      });
    });

    if (!customChrome) {
      App.openedWindows[windowType].center();
    }

    // if main window is ready to show, close the splash window and show the main window
    App.openedWindows[windowType].once(ElectronAppEvents.READY_TO_SHOW, () => {
      if (customChrome) {
        configureMainWindowChrome(App.openedWindows[windowType]);
      }
      App.openedWindows[windowType].show();
    });

    // handle all external redirects in a new browser window
    // App.mainWindow.webContents.on('will-navigate', App.onRedirect);
    // App.mainWindow.webContents.on('new-window', (event, url, frameName, disposition, options) => {
    //     App.onRedirect(event, url);
    // });
  }
}
