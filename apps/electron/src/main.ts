import SquirrelEvents from './app/events/squirrel.events';
import ElectronEvents from './app/events/electron.events';
import UpdateEvents from './app/events/update.events';
import { app, BrowserWindow, dialog, protocol } from 'electron';
import App from './app/app';
import { reportFatalStartupError } from './app/startup-error';

export default class Main {
  static initialize() {
    process.on('uncaughtException', (error) => {
      let userDataPath: string | undefined;
      try {
        userDataPath = app.getPath('userData');
      } catch {
        userDataPath = undefined;
      }
      reportFatalStartupError({
        title: 'LyriCast — критическая ошибка',
        summary: 'Неперехваченная ошибка в главном процессе Electron.',
        error,
        userDataPath,
        showErrorBox: (title, content) => dialog.showErrorBox(title, content),
      });
      app.exit(1);
    });

    process.on('unhandledRejection', (reason) => {
      console.error('[Main] Unhandled promise rejection:', reason);
    });

    if (process.env.LYRICAST_USER_DATA_PATH) {
      app.setPath('userData', process.env.LYRICAST_USER_DATA_PATH);
    }

    // Set basic flag for packaged state; detailed paths are configured in App.onReady
    process.env.IS_PACKAGED = String(app.isPackaged);

    if (SquirrelEvents.handleEvents()) {
      // squirrel event handled (except first run event) and app will exit in 1000ms, so don't do anything else
      app.quit();
    }

    /**
     * Регистрируем протокол для взаимодействия фронта с воркерами не светя при этом реальные порты и прочее
     */
    protocol.registerSchemesAsPrivileged([
      {
        scheme: 'svc',
        privileges: {
          secure: true,
          standard: true,
          supportFetchAPI: true,
          corsEnabled: true,
          stream: true,
        },
      },
    ]);
  }

  static bootstrapApp() {
    App.main(app, BrowserWindow);
  }

  static bootstrapAppEvents() {
    ElectronEvents.bootstrapElectronEvents();

    // initialize auto updater service
    if (!App.isDevelopmentMode()) {
      UpdateEvents.initAutoUpdateService();
    }
  }
}

// handle setup events as quickly as possible
Main.initialize();

// bootstrap app
Main.bootstrapApp();
Main.bootstrapAppEvents();
