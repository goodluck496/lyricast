import { TestBed } from '@angular/core/testing';
import { LANGUAGE_STORAGE_KEY } from '../i18n/i18n.types';
import { UserSettingsService } from './user-settings.service';
import { WindowService } from './window.service';

describe('UserSettingsService language persistence', () => {
  let loadUserSettingsMock: jest.Mock<Promise<unknown>, []>;
  let saveUserSettingsMock: jest.Mock<Promise<void>, [Record<string, unknown>]>;

  const createService = () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: WindowService,
          useValue: {
            electronContext: {
              loadUserSettings: loadUserSettingsMock,
              saveUserSettings: saveUserSettingsMock,
            },
          },
        },
      ],
    });
    return TestBed.inject(UserSettingsService);
  };

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.body.style.fontFamily = '';
    loadUserSettingsMock = jest.fn().mockResolvedValue(null);
    saveUserSettingsMock = jest.fn().mockResolvedValue(undefined);
  });

  it('resolves language with priority Electron -> localStorage -> ru', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    loadUserSettingsMock.mockResolvedValue({
      theme: 'dark',
      language: 'kk',
    });

    const service = createService();
    const loaded = await service.loadAndApplyAppearance();

    expect(loaded?.language).toBe('kk');
    expect(loaded?.theme).toBe('dark');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('kk');
  });

  it('falls back to localStorage and then ru for legacy settings or unknown codes', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ky');
    loadUserSettingsMock.mockResolvedValue({
      theme: 'light',
      font: 'Inter',
    });

    const service = createService();
    const loadedFromLegacy = await service.loadAndApplyAppearance();
    expect(loadedFromLegacy?.language).toBe('ky');
    expect(loadedFromLegacy?.theme).toBe('light');

    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'invalid-lang');
    loadUserSettingsMock.mockResolvedValue({
      theme: 'dark',
      language: 'de',
    });

    const loadedFromInvalid = await service.loadAndApplyAppearance();
    expect(loadedFromInvalid?.language).toBe('ru');
  });

  it('preserves other settings when saving language and preserves language when saving appearance', async () => {
    let persisted: Record<string, unknown> = {
      theme: 'dark',
      font: 'Inter',
      snowEnabled: true,
      ambientBackgroundEnabled: false,
      ambientBackgroundPreset: 'aurora',
      newSongsEnabled: true,
    };

    loadUserSettingsMock.mockImplementation(async () => ({ ...persisted }));
    saveUserSettingsMock.mockImplementation(async (next) => {
      persisted = { ...next };
    });

    const service = createService();
    await service.saveLanguage('en');

    expect(persisted).toEqual({
      theme: 'dark',
      font: 'Inter',
      snowEnabled: true,
      ambientBackgroundEnabled: false,
      ambientBackgroundPreset: 'aurora',
      newSongsEnabled: true,
      language: 'en',
    });
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');

    await service.saveAppearanceSnapshot({
      theme: 'light',
      font: 'Roboto',
      snowEnabled: false,
      ambientBackgroundEnabled: true,
      ambientBackgroundPreset: 'lagoon',
    });

    expect(persisted).toEqual({
      theme: 'light',
      font: 'Roboto',
      snowEnabled: false,
      ambientBackgroundEnabled: true,
      ambientBackgroundPreset: 'lagoon',
      newSongsEnabled: true,
      language: 'en',
    });
  });

  it('handles storage failures without blocking subsequent saves and preserves order on rapid switches', async () => {
    const savedLanguages: string[] = [];
    let failNextSave = true;

    loadUserSettingsMock.mockResolvedValue({ theme: 'dark' });
    saveUserSettingsMock.mockImplementation(async (next) => {
      if (failNextSave) {
        failNextSave = false;
        throw new Error('Disk full');
      }
      if (typeof next['language'] === 'string') {
        savedLanguages.push(next['language']);
      }
    });

    const service = createService();

    // First save fails, subsequent rapid saves must still succeed in order.
    await Promise.all([
      service.saveLanguage('en'),
      service.saveLanguage('ky'),
      service.saveLanguage('kk'),
    ]);

    expect(savedLanguages).toEqual(['ky', 'kk']);
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('kk');
  });

  it('handles unavailable Electron storage during loadAndApplyAppearance safely', async () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    loadUserSettingsMock.mockRejectedValue(new Error('IPC unavailable'));

    const service = createService();
    const loaded = await service.loadAndApplyAppearance();

    expect(loaded).toEqual({ language: 'en' });
  });
});
