export function mediaPlaybackErrorMessage(kind: 'audio' | 'video', error: Pick<MediaError, 'code'> | null): string {
  const label = kind === 'audio' ? 'аудио' : 'видео';
  if (error?.code === 2) return `Не удалось загрузить ${label}. Проверьте доступность ссылки или выберите файл с компьютера.`;
  if (error?.code === 3) return `Не удалось декодировать ${label}: файл повреждён или формат не поддерживается.`;
  return `Ссылка не отдала поддерживаемый ${kind === 'audio' ? 'аудиофайл' : 'видеофайл'}. Нужна прямая ссылка на файл, а не страница скачивания. Можно добавить скачанный файл через «Выбрать файл».`;
}

/** Validate using the same browser decoder as casting, without starting playback. */
export function validateAudioSource(url: string): Promise<void> {
  const player = document.createElement('audio');
  player.preload = 'metadata';
  player.muted = true;
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      player.removeEventListener('loadedmetadata', loaded);
      player.removeEventListener('error', failed);
      player.removeAttribute('src');
      player.load();
    };
    const loaded = () => { cleanup(); resolve(); };
    const failed = () => {
      const message = mediaPlaybackErrorMessage('audio', player.error);
      cleanup();
      reject(new Error(message));
    };
    // A remote server may never return metadata: keep the modal's busy state bounded.
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Сервер не ответил на проверку аудио. Попробуйте прямую ссылку или выберите скачанный файл.'));
    }, 15000);
    player.addEventListener('loadedmetadata', loaded, { once: true });
    player.addEventListener('error', failed, { once: true });
    player.src = url;
    player.load();
  });
}
