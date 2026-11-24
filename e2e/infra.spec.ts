import { test, expect } from './fixtures/electron-app.fixture';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';

test.describe('Electron E2E Infrastructure & Isolation', () => {
  test('should launch electron with isolated userData and initialized preload API', async ({
    firstWindow,
    userDataDir,
  }) => {
    // 1. Verify main window is opened and loaded
    expect(firstWindow).toBeDefined();
    await firstWindow.waitForLoadState('domcontentloaded');

    // 2. Verify window.electron is exposed from preload
    const hasElectronApi = await firstWindow.evaluate(() => {
      return typeof (window as any).electron !== 'undefined';
    });
    expect(hasElectronApi).toBe(true);

    const platform = await firstWindow.evaluate(() => {
      return (window as any).electron?.platform;
    });
    expect(platform).toBe(process.platform);

    const appVersion = await firstWindow.evaluate(async () => {
      return await (window as any).electron?.getAppVersion();
    });
    expect(typeof appVersion).toBe('string');

    // 3. Verify databases are created inside isolated userDataDir
    const assetsDbPath = path.join(userDataDir, 'databases', 'assets.sqlite');
    const freeSlideDbPath = path.join(userDataDir, 'databases', 'free-slide.sqlite');

    expect(fs.existsSync(assetsDbPath)).toBe(true);
    expect(fs.existsSync(freeSlideDbPath)).toBe(true);

    // 4. Verify real user profile has not been polluted
    const realUserDataDir =
      process.env.APPDATA
        ? path.join(process.env.APPDATA, 'LyriCast')
        : path.join(os.homedir(), '.config', 'LyriCast');

    if (fs.existsSync(realUserDataDir)) {
      expect(userDataDir).not.toBe(realUserDataDir);
    }
  });
});
