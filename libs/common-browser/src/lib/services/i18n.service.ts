import { DOCUMENT } from '@angular/common';
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { PrimeNG } from 'primeng/config';
import {
  APP_LANGUAGE_OPTIONS,
  AppLanguage,
  AppLanguageOption,
  DEFAULT_APP_LANGUAGE,
  isAppLanguage,
  isPluralForms,
  LANGUAGE_STORAGE_KEY,
  PluralForms,
  PRIMENG_TRANSLATIONS,
  TRANSLATIONS,
  TranslationKey,
  TranslationLeaf,
  TranslationParams,
  TranslationTree,
} from '../i18n';
import { UserSettingsService } from './user-settings.service';

function isTranslationTree(value: unknown): value is TranslationTree {
  return typeof value === 'object' && value !== null && !isPluralForms(value);
}

function lookupTranslation(
  tree: TranslationTree,
  key: string
): TranslationLeaf | undefined {
  const segments = key.split('.');
  let current: TranslationTree | TranslationLeaf = tree;

  for (const segment of segments) {
    if (!isTranslationTree(current)) {
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(current, segment)) {
      return undefined;
    }
    current = current[segment];
  }

  return typeof current === 'string' || isPluralForms(current)
    ? current
    : undefined;
}

function selectRussianPluralCategory(count: number): keyof PluralForms {
  const abs = Math.abs(count);
  const mod100 = abs % 100;
  const mod10 = abs % 10;

  if (!Number.isInteger(abs)) {
    return 'other';
  }
  if (mod10 === 1 && mod100 !== 11) {
    return 'one';
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'few';
  }
  if (mod10 === 0 || (mod10 >= 5 && mod10 <= 9) || (mod100 >= 11 && mod100 <= 14)) {
    return 'many';
  }
  return 'other';
}

function resolvePluralForm(
  forms: PluralForms,
  count: number,
  lang: AppLanguage
): string {
  let category: string;
  try {
    category = new Intl.PluralRules(lang).select(count);
  } catch {
    category =
      lang === 'ru'
        ? selectRussianPluralCategory(count)
        : Math.abs(count) === 1
          ? 'one'
          : 'other';
  }

  if (category === 'one') {
    return forms.one;
  }
  if (category === 'few' && typeof forms.few === 'string') {
    return forms.few;
  }
  if (category === 'many' && typeof forms.many === 'string') {
    return forms.many;
  }
  return forms.other;
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) {
    return template;
  }

  return template.replace(
    /\{\{\s*([\w.-]+)\s*\}\}|\{\s*([\w.-]+)\s*\}/g,
    (match, doubleKey: string | undefined, singleKey: string | undefined) => {
      const paramKey = doubleKey ?? singleKey;
      if (paramKey && Object.prototype.hasOwnProperty.call(params, paramKey)) {
        return String(params[paramKey]);
      }
      return match;
    }
  );
}

@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly userSettings = inject(UserSettingsService);
  private readonly primeNG = inject(PrimeNG, { optional: true });
  private readonly document = inject(DOCUMENT, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private readonly currentLanguage = signal<AppLanguage>(
    this.readCachedLanguage()
  );
  private readonly readySignal = signal(false);
  private userChanged = false;
  private resolveReady?: (lang: AppLanguage) => void;
  private readonly readyPromise: Promise<AppLanguage>;

  readonly language = this.currentLanguage.asReadonly();
  readonly isReady = this.readySignal.asReadonly();
  readonly dictionary = computed(() => TRANSLATIONS[this.currentLanguage()]);
  readonly languages: readonly AppLanguageOption[] = APP_LANGUAGE_OPTIONS;

  constructor() {
    this.readyPromise = new Promise<AppLanguage>((resolve) => {
      this.resolveReady = resolve;
    });

    this.applySideEffects(this.currentLanguage());
    this.bindStorageSync();
  }

  whenReady(): Promise<AppLanguage> {
    return this.readyPromise;
  }

  applyLoadedLanguage(language: unknown): AppLanguage {
    if (this.userChanged) {
      this.markReady();
      return this.currentLanguage();
    }

    const nextLang = isAppLanguage(language) ? language : DEFAULT_APP_LANGUAGE;
    if (this.currentLanguage() !== nextLang) {
      this.currentLanguage.set(nextLang);
    }
    this.applySideEffects(nextLang);
    this.markReady();
    return nextLang;
  }

  markReady(): void {
    if (!this.readySignal()) {
      this.readySignal.set(true);
    }
    if (this.resolveReady) {
      this.resolveReady(this.currentLanguage());
      this.resolveReady = undefined;
    }
  }

  setLanguage(language: AppLanguage): Promise<void> {
    if (!isAppLanguage(language)) {
      return Promise.resolve();
    }

    this.userChanged = true;
    const changed = this.currentLanguage() !== language;
    if (changed) {
      this.currentLanguage.set(language);
    }
    this.applySideEffects(language);
    this.markReady();

    if (!changed) {
      return Promise.resolve();
    }

    return this.userSettings.saveLanguage(language);
  }

  t(key: TranslationKey, params?: TranslationParams): string;
  t(key: string, params?: TranslationParams): string;
  t(key: string, params?: TranslationParams): string {
    const lang = this.currentLanguage();
    const activeLeaf = lookupTranslation(this.dictionary(), key);
    const fallbackLeaf =
      lang === DEFAULT_APP_LANGUAGE
        ? undefined
        : lookupTranslation(TRANSLATIONS[DEFAULT_APP_LANGUAGE], key);

    let resolvedLang = lang;
    let leaf = activeLeaf;

    if (
      leaf === undefined ||
      (typeof leaf === 'string' && leaf.trim().length === 0)
    ) {
      leaf = fallbackLeaf;
      resolvedLang = DEFAULT_APP_LANGUAGE;
    }

    if (leaf === undefined) {
      return key;
    }

    const template = isPluralForms(leaf)
      ? resolvePluralForm(
          leaf,
          typeof params?.['count'] === 'number' ? params['count'] : 0,
          resolvedLang
        )
      : leaf;

    return interpolate(template, params);
  }

  private applyExternalLanguage(language: AppLanguage): void {
    if (this.currentLanguage() !== language) {
      this.currentLanguage.set(language);
    }
    this.applySideEffects(language);
  }

  private applySideEffects(language: AppLanguage): void {
    if (this.document?.documentElement) {
      this.document.documentElement.lang = language;
    }
    this.primeNG?.setTranslation(PRIMENG_TRANSLATIONS[language]);
  }

  private readCachedLanguage(): AppLanguage {
    try {
      const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (isAppLanguage(stored)) {
        return stored;
      }
    } catch {
      // Storage may be unavailable in restricted contexts.
    }
    return DEFAULT_APP_LANGUAGE;
  }

  private bindStorageSync(): void {
    if (
      typeof window === 'undefined' ||
      typeof window.addEventListener !== 'function'
    ) {
      return;
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key !== LANGUAGE_STORAGE_KEY) {
        return;
      }
      const nextLang = isAppLanguage(event.newValue)
        ? event.newValue
        : DEFAULT_APP_LANGUAGE;
      this.applyExternalLanguage(nextLang);
    };

    window.addEventListener('storage', onStorage);
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('storage', onStorage);
    });
  }
}
