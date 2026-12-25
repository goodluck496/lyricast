import { validateAudioSource } from './media-source';

describe('Audio link validation', () => {
  let player: HTMLAudioElement;
  beforeEach(() => {
    jest.useFakeTimers();
    player = document.createElement('audio');
    jest.spyOn(document, 'createElement').mockReturnValue(player);
    jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
    jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  });
  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

  it('accepts decoded metadata without starting playback and releases the temporary source', async () => {
    const validation = validateAudioSource('https://example.test/audio.mp3');
    expect(player.preload).toBe('metadata');
    expect(player.muted).toBe(true);
    player.dispatchEvent(new Event('loadedmetadata'));
    await validation;
    expect(player.hasAttribute('src')).toBe(false);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('rejects a download endpoint that redirects to a webpage instead of audio', async () => {
    const validation = validateAudioSource('https://example.test/index.php?do=download&id=1');
    Object.defineProperty(player, 'error', { value: { code: 4 } });
    player.dispatchEvent(new Event('error'));
    await expect(validation).rejects.toThrow('Нужна прямая ссылка на файл');
    expect(player.hasAttribute('src')).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('leaves the modal recoverable when the server never returns metadata', async () => {
    const validation = validateAudioSource('https://example.test/stalled');
    jest.advanceTimersByTime(15000);
    await expect(validation).rejects.toThrow('Сервер не ответил');
    expect(player.hasAttribute('src')).toBe(false);
  });
});
