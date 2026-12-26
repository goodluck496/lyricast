import * as fs from 'fs';
import { dirname, join } from 'path';

export interface FatalStartupErrorOptions {
  title: string;
  summary: string;
  error: unknown;
  userDataPath?: string;
  showDialog?: boolean;
  showErrorBox?: (title: string, content: string) => void;
}

export function formatStartupError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ? `${error.message}\n\n${error.stack}` : error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  try {
    return JSON.stringify(error, null, 2);
  } catch {
    return String(error);
  }
}

export function writeStartupErrorLog(
  userDataPath: string,
  title: string,
  detail: string
): string | null {
  try {
    const logPath = join(userDataPath, 'logs', 'startup.log');
    fs.mkdirSync(dirname(logPath), { recursive: true });
    const entry = `[${new Date().toISOString()}] ${title}\n${detail}\n\n`;
    fs.appendFileSync(logPath, entry, 'utf-8');
    return logPath;
  } catch {
    return null;
  }
}

export function reportFatalStartupError(
  options: FatalStartupErrorOptions
): string | null {
  const detail = formatStartupError(options.error);
  console.error(`[StartupError] ${options.title}: ${options.summary}`, options.error);

  const logPath = options.userDataPath
    ? writeStartupErrorLog(options.userDataPath, `${options.title}: ${options.summary}`, detail)
    : null;

  const shouldShowDialog =
    options.showDialog !== undefined
      ? options.showDialog
      : process.env.LYRICAST_E2E !== '1';

  if (shouldShowDialog && options.showErrorBox) {
    const messageLines = [
      options.summary,
      '',
      detail.slice(0, 1500),
      ...(logPath ? ['', `Лог сохранён: ${logPath}`] : []),
    ];
    try {
      options.showErrorBox(options.title, messageLines.join('\n'));
    } catch (dialogError) {
      console.error('[StartupError] Failed to display error dialog:', dialogError);
    }
  }

  return logPath;
}
