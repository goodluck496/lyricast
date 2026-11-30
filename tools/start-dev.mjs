import concurrently from 'concurrently';
import { createWriteStream, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { PassThrough, Writable } from 'node:stream';
import { stripVTControlCharacters } from 'node:util';

const started = performance.now();
const elapsed = () => ((performance.now() - started) / 1000).toFixed(1) + ' с';
const logPath = join(mkdtempSync(join(tmpdir(), 'lyricast-dev-')), 'start.log');
const log = createWriteStream(logPath);
const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const workers = Object.keys(scripts).filter(name => name.endsWith('-worker:build:watch'));
const npm = 'npm run --silent ';

console.log('1. Запускаю Angular и воркеры параллельно (' + workers.length + ').');
console.log('2. Electron ждёт ответа Angular на http://localhost:4200');
console.log('Полный журнал: ' + logPath);

const { commands, result } = concurrently([
  { name: 'Angular', command: npm + '_browser:serve' },
  ...workers.map(script => ({
    name: script.replace('-worker:build:watch', ''),
    command: npm + script,
  })),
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

      if (line.trim() === 'LYRICAST_BROWSER_READY') {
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
