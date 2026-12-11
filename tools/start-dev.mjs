import concurrently from 'concurrently';
import { createWriteStream, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { PassThrough, Writable } from 'node:stream';
import { stripVTControlCharacters } from 'node:util';

const started = performance.now();
const elapsed = () => ((performance.now() - started) / 1000).toFixed(1) + ' с';
const logPath = join(mkdtempSync(join(tmpdir(), 'lyricast-dev-')), 'start.log');
const log = createWriteStream(logPath);
const npm = 'npm run --silent ';

// Параллельные watch-задачи могут исчерпать таймаут подключения плагинов Nx.
process.env.NX_ISOLATE_PLUGINS ??= 'false';
process.env.WORKERS_READY_TIMEOUT_MS ??= '20000';

console.log('1. Запускаю Angular и воркеры параллельно.');
console.log('2. Electron ждёт ответа Angular на http://localhost:4200');
console.log('Полный журнал: ' + logPath);

const { commands, result } = concurrently([
  { name: 'Angular', command: npm + '_browser:serve' },
  { name: 'Workers', command: npm + '_start-all-workers' },
  { name: 'Electron', command: npm + '_wait-on-start:browser && echo LYRICAST_BROWSER_READY && ' + npm + '_electron:serve' },
], {
  killOthersOn: ['failure', 'success'],
  killTimeout: 5000,
  outputStream: new Writable({ write(_chunk, _encoding, done) { done(); } }),
});

for (const command of commands) {
  const tail = [];
  let buildingSince = started;
  let initialBuild = true;
  for (const [source, isStderr] of [[command.stdout, false], [command.stderr, true]]) {
    const stream = new PassThrough();
    source.subscribe(chunk => stream.write(chunk));
    command.close.subscribe(() => stream.end());
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    lines.on('line', raw => {
      const line = stripVTControlCharacters(raw).trimEnd();
      const prefix = '[' + elapsed() + '][' + command.name + '] ';
      log.write(prefix + line + '\n');
      if (!line.trim()) return;
      tail.push(line);
      if (tail.length > 12) tail.shift();

      // Nx Electron пересылает вывод дочернего процесса, но не его код выхода.
      if (command.name === 'Electron' && line.startsWith('LYRICAST_WORKERS_START_FAILED ')) {
        console.error(prefix + line);
        console.error('Dev-запуск остановлен. Полный журнал: ' + logPath);
        process.exitCode = 1;
        for (const runningCommand of commands) runningCommand.kill('SIGTERM');
      } else if (line.trim() === 'LYRICAST_BROWSER_READY') {
        buildingSince = performance.now();
        console.log(prefix + '3. Angular отвечает. Запускаю Electron.');
      } else if (/\bcompiled successfully\b|\bcompiled with (?:\d+ )?warnings?\b/i.test(line)) {
        const duration = ((performance.now() - buildingSince) / 1000).toFixed(1);
        const timing = initialBuild ? ' (от запуска этапа ' + duration + ' с)' : '';
        console.log(prefix + line.trim() + timing);
        initialBuild = false;
      } else if (isStderr || /\berror\b|\bwarn(?:ing)?\b|exception|failed|\bTS\d{4}\b|^\s*at\s|Time:\s*\d+\s*ms|workers are ready/i.test(line)) {
        console.log(prefix + line);
      }
    });
  }
  command.error.subscribe(error => console.error('[' + command.name + '] ' + error));
  command.close.subscribe(({ killed, exitCode }) => {
    if (!killed && exitCode !== 0) {
      console.error('[' + command.name + '] Завершился с кодом ' + exitCode + '. Последние строки:\n' + tail.join('\n'));
    }
  });
}

try {
  await result;
} catch {
  process.exitCode = 1;
} finally {
  log.end();
}
