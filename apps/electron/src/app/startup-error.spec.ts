import * as fs from 'fs';
import * as os from 'os';
import { join } from 'path';
import {
  formatStartupError,
  reportFatalStartupError,
} from './startup-error';

describe('startup-error', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(join(os.tmpdir(), 'lyricast-startup-err-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('formats Error instances with message and stack', () => {
    const text = formatStartupError(new Error('worker boom'));
    expect(text).toContain('worker boom');
  });

  it('writes startup.log and invokes native showErrorBox when dialog is enabled', () => {
    const showErrorBox = jest.fn();
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const logPath = reportFatalStartupError({
      title: 'LyriCast — ошибка запуска',
      summary: 'Не удалось запустить воркеры Electron.',
      error: new Error('workers timeout'),
      userDataPath: tempDir,
      showDialog: true,
      showErrorBox,
    });

    errorSpy.mockRestore();

    expect(logPath).toBe(join(tempDir, 'logs', 'startup.log'));
    expect(fs.existsSync(logPath!)).toBe(true);
    expect(fs.readFileSync(logPath!, 'utf-8')).toContain('workers timeout');
    expect(showErrorBox).toHaveBeenCalledTimes(1);
    expect(showErrorBox.mock.calls[0][0]).toBe('LyriCast — ошибка запуска');
    expect(showErrorBox.mock.calls[0][1]).toContain('workers timeout');
    expect(showErrorBox.mock.calls[0][1]).toContain('startup.log');
  });

  it('skips native dialog when showDialog is false (e.g. E2E mode)', () => {
    const showErrorBox = jest.fn();
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    reportFatalStartupError({
      title: 'LyriCast — ошибка запуска',
      summary: 'Ошибка файлового сервера.',
      error: 'EADDRINUSE',
      userDataPath: tempDir,
      showDialog: false,
      showErrorBox,
    });

    errorSpy.mockRestore();

    expect(showErrorBox).not.toHaveBeenCalled();
  });
});
