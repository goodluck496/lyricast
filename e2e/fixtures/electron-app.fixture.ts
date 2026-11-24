import {
  test as base,
  _electron as electron,
  ElectronApplication,
  Page,
} from '@playwright/test';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { randomUUID } from 'crypto';

export interface ElectronAppFixtures {
  userDataDir: string;
  electronApp: ElectronApplication;
  firstWindow: Page;
}

export const test = base.extend<ElectronAppFixtures>({
  userDataDir: async ({}, use) => {
    const tempDir = path.join(os.tmpdir(), `lyricast-e2e-${randomUUID()}`);
    await fs.promises.mkdir(path.join(tempDir, 'databases'), { recursive: true });
    await fs.promises.mkdir(path.join(tempDir, 'user-assets'), { recursive: true });

    await use(tempDir);

    for (let i = 0; i < 5; i++) {
      try {
        if (fs.existsSync(tempDir)) {
          await fs.promises.rm(tempDir, { recursive: true, force: true });
        }
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  },

  electronApp: async ({ userDataDir }, use) => {
    const mainPath = path.resolve(process.cwd(), 'dist/apps/electron/main.js');

    const app = await electron.launch({
      args: [mainPath, '--no-sandbox', '--disable-gpu'],
      env: {
        ...process.env,
        LYRICAST_USER_DATA_PATH: userDataDir,
        LYRICAST_E2E: '1',
        LYRICAST_SERVE_STATIC: '1',
        NODE_ENV: 'test',
      },
    });

    const proc = app.process();
    proc.stdout?.on('data', (d) => process.stdout.write(`[Electron stdout] ${d}`));
    proc.stderr?.on('data', (d) => process.stderr.write(`[Electron stderr] ${d}`));

    try {
      await use(app);
    } finally {
      try {
        await Promise.race([
          app.close(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('app.close timeout')), 5000)
          ),
        ]);
      } catch (err) {
        console.warn('[Teardown] Electron app.close did not complete cleanly:', err);
      }

      if (proc && proc.exitCode === null && !proc.killed) {
        try {
          proc.kill();
        } catch {
          // ignore
        }
      }
    }
  },

  firstWindow: async ({ electronApp }, use) => {
    const window = await electronApp.firstWindow();
    await use(window);
  },
});

export { expect } from '@playwright/test';
