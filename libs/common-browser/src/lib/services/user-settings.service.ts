import { computed, inject, Injectable, signal } from '@angular/core';
import {
  AppLanguage,
  DEFAULT_APP_LANGUAGE,
  isAppLanguage,
  LANGUAGE_STORAGE_KEY,
} from '../i18n/i18n.types';
import { Pages } from '../pages.types';
import type { AmbientBackgroundPresetId } from './ambient-background.service';
import { WindowService } from './window.service';

export type UserAppearanceSettings = {
  theme?: 'dark' | 'light';
  font?: string;
  snowEnabled?: boolean;
  ambientBackgroundEnabled?: boolean;
  ambientBackgroundPreset?: AmbientBackgroundPresetId;
  language?: AppLanguage;
};

@Injectable({ providedIn: 'root' })
export class UserSettingsService {
  private windowSrv = inject(WindowService);
  private loading?: Promise<UserAppearanceSettings | null>;
  private saving = Promise.resolve();
  private songsChoiceChanged = false;
  private languageChoiceChanged = false;
  private readonly newSongs = signal(this.readNewSongsPreference());
  readonly newSongsEnabled = this.newSongs.asReadonly();
  readonly songsPagePath = computed(() => this.newSongsEnabled()
    ? [Pages.MAIN, Pages.SONGS_FEATURE, 'pixi', Pages.SONGS]
    : [Pages.MAIN, Pages.SONGS_FEATURE, Pages.SONGS]);

  setNewSongsEnabled(enabled: boolean): Promise<void> {
    this.songsChoiceChanged = true;
    this.newSongs.set(enabled);
    this.cacheNewSongsPreference(enabled);
    return this.saveSnapshot({ newSongsEnabled: enabled });
  }

  saveLanguage(language: AppLanguage): Promise<void> {
    this.languageChoiceChanged = true;
    this.cacheLanguagePreference(language);
    return this.saveSnapshot({ language });
  }

  loadAndApplyAppearance(): Promise<UserAppearanceSettings | null> {
    return this.loading ??= this.loadAppearance().finally(() => { this.loading = undefined; });
  }

  private async loadAppearance(): Promise<UserAppearanceSettings | null> {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return null;
    }

    let loaded: unknown = null;
    try {
      loaded = await this.windowSrv.electronContext.loadUserSettings();
    } catch {
      loaded = null;
    }

    if (!loaded || typeof loaded !== 'object') {
      return {
        language: this.resolveLanguage(undefined),
      };
    }

    if ('newSongsEnabled' in loaded && typeof loaded.newSongsEnabled === 'boolean' && !this.songsChoiceChanged) {
      this.newSongs.set(loaded.newSongsEnabled);
      this.cacheNewSongsPreference(loaded.newSongsEnabled);
    }

    const loadedLanguage = 'language' in loaded ? loaded.language : undefined;
    const resolvedLanguage = this.resolveLanguage(loadedLanguage);
    if (isAppLanguage(loadedLanguage) && !this.languageChoiceChanged) {
      this.cacheLanguagePreference(loadedLanguage);
    }

    const s = loaded as any;
    const html = document.documentElement;
    const body = document.body;

    const result: UserAppearanceSettings = {
      language: resolvedLanguage,
    };

    try {
      if (s.theme === 'dark' || s.theme === 'light') {
        result.theme = s.theme;
        try {
          localStorage.setItem('lyricast.theme', s.theme);
        } catch {}

        if (s.theme === 'dark') {
          html.classList.add('my-app-dark');
        } else {
          html.classList.remove('my-app-dark');
        }
      }

      if (typeof s.font === 'string' && s.font) {
        result.font = s.font;
        try {
          localStorage.setItem('lyricast.font', s.font);
        } catch {}

        if (s.font === 'sans-serif') {
          body.style.fontFamily = 'sans-serif';
        } else {
          body.style.fontFamily = `"${s.font}", sans-serif`;
        }
      }

      if (typeof s.snowEnabled === 'boolean') {
        result.snowEnabled = s.snowEnabled;
      }

      if (typeof s.ambientBackgroundEnabled === 'boolean') {
        result.ambientBackgroundEnabled = s.ambientBackgroundEnabled;
        try {
          localStorage.setItem(
            'lyricast.ambient-background',
            s.ambientBackgroundEnabled ? 'on' : 'off'
          );
        } catch {}
      }

      if (
        s.ambientBackgroundPreset === 'aurora' ||
        s.ambientBackgroundPreset === 'lagoon' ||
        s.ambientBackgroundPreset === 'dusk'
      ) {
        result.ambientBackgroundPreset = s.ambientBackgroundPreset;
        try {
          localStorage.setItem(
            'lyricast.ambient-background-preset',
            s.ambientBackgroundPreset
          );
        } catch {}
      }
    } catch {}

    return result;
  }

  async saveAppearanceSnapshot(settings: {
    theme: 'dark' | 'light';
    font: string;
    snowEnabled: boolean;
    ambientBackgroundEnabled: boolean;
    ambientBackgroundPreset: AmbientBackgroundPresetId;
    language?: AppLanguage;
  }): Promise<void> {
    if (isAppLanguage(settings.language)) {
      this.languageChoiceChanged = true;
      this.cacheLanguagePreference(settings.language);
    }
    return this.saveSnapshot(settings);
  }

  private resolveLanguage(electronLanguage: unknown): AppLanguage {
    if (isAppLanguage(electronLanguage)) {
      return electronLanguage;
    }

    const cached = this.readLanguagePreference();
    if (cached) {
      return cached;
    }

    return DEFAULT_APP_LANGUAGE;
  }

  private readLanguagePreference(): AppLanguage | null {
    try {
      const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      return isAppLanguage(stored) ? stored : null;
    } catch {
      return null;
    }
  }

  private cacheLanguagePreference(language: AppLanguage): void {
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      /* Electron settings remain the persistent source. */
    }
  }

  private readNewSongsPreference(): boolean {
    try { return localStorage.getItem('lyricast.newSongsEnabled') === 'true'; }
    catch { return false; }
  }

  private cacheNewSongsPreference(enabled: boolean): void {
    try { localStorage.setItem('lyricast.newSongsEnabled', String(enabled)); }
    catch { /* Electron settings remain the persistent source. */ }
  }

  private saveSnapshot(settings: object): Promise<void> {
    this.saving = this.saving.then(async () => {
      const existingRaw =
        (await this.windowSrv.electronContext.loadUserSettings());
      const existing =
        typeof existingRaw === 'object' && existingRaw !== null
          ? existingRaw
          : {};
      await this.windowSrv.electronContext.saveUserSettings({
        ...existing,
        ...settings,
      });
    }).catch(() => { /* Keep the local preference if Electron storage is unavailable. */ });
    return this.saving;
  }
}
