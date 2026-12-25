import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PrimeNG } from 'primeng/config';
import {
  APP_LANGUAGE_OPTIONS,
  AppLanguage,
  DEFAULT_APP_LANGUAGE,
  isPluralForms,
  LANGUAGE_STORAGE_KEY,
  PRIMENG_TRANSLATIONS,
  SUPPORTED_APP_LANGUAGES,
  TRANSLATIONS,
  TranslationLeaf,
  TranslationTree,
} from '../i18n';
import { TranslatePipe } from '../pipes/translate.pipe';
import { I18nService } from './i18n.service';
import { UserSettingsService } from './user-settings.service';

function collectLeafEntries(
  tree: TranslationTree,
  prefix = ''
): Map<string, TranslationLeaf> {
  const entries = new Map<string, TranslationLeaf>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string' || isPluralForms(value)) {
      entries.set(path, value);
    } else {
      for (const [nestedKey, nestedValue] of collectLeafEntries(value, path)) {
        entries.set(nestedKey, nestedValue);
      }
    }
  }
  return entries;
}

function extractPlaceholders(leaf: TranslationLeaf): string[] {
  const texts =
    typeof leaf === 'string'
      ? [leaf]
      : [leaf.one, leaf.few, leaf.many, leaf.other].filter(
          (item): item is string => typeof item === 'string'
        );

  const names = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(
      /\{\{\s*([\w.-]+)\s*\}\}|\{\s*([\w.-]+)\s*\}/g
    )) {
      const name = match[1] ?? match[2];
      if (name) {
        names.add(name);
      }
    }
  }
  return Array.from(names).sort();
}

@Component({
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span data-testid="nav">{{ 'nav.bible' | translate }}</span>
    <span data-testid="count">{{
      'bible.versesCount' | translate : { count: 2 }
    }}</span>
  `,
})
class TestTranslateHostComponent {
  readonly i18n = inject(I18nService);
}

describe('I18nService and TranslatePipe', () => {
  let saveLanguageMock: jest.Mock<Promise<void>, [AppLanguage]>;
  let setTranslationMock: jest.Mock;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = '';
    saveLanguageMock = jest.fn().mockResolvedValue(undefined);
    setTranslationMock = jest.fn();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: UserSettingsService,
          useValue: {
            saveLanguage: saveLanguageMock,
          },
        },
        {
          provide: PrimeNG,
          useValue: {
            setTranslation: setTranslationMock,
          },
        },
      ],
    });
  });

  it('keeps identical key sets and parameter placeholders across all four dictionaries', () => {
    const ruEntries = collectLeafEntries(TRANSLATIONS.ru);
    const ruKeys = Array.from(ruEntries.keys()).sort();

    expect(ruKeys.length).toBeGreaterThan(0);
    expect(APP_LANGUAGE_OPTIONS.map((o) => o.code)).toEqual(
      Array.from(SUPPORTED_APP_LANGUAGES)
    );

    for (const lang of SUPPORTED_APP_LANGUAGES) {
      const langEntries = collectLeafEntries(TRANSLATIONS[lang]);
      expect(Array.from(langEntries.keys()).sort()).toEqual(ruKeys);

      for (const key of ruKeys) {
        const ruLeaf = ruEntries.get(key);
        const langLeaf = langEntries.get(key);
        expect(langLeaf).toBeDefined();
        expect(isPluralForms(langLeaf)).toBe(isPluralForms(ruLeaf));
        if (ruLeaf && langLeaf) {
          expect(extractPlaceholders(langLeaf)).toEqual(
            extractPlaceholders(ruLeaf)
          );
        }
      }
    }
  });

  it('switches between all four locales, updates html lang and PrimeNG, and translates plurals', async () => {
    const i18n = TestBed.inject(I18nService);

    expect(i18n.language()).toBe(DEFAULT_APP_LANGUAGE);
    expect(document.documentElement.lang).toBe('ru');
    expect(setTranslationMock).toHaveBeenCalledWith(PRIMENG_TRANSLATIONS.ru);
    expect(i18n.t('nav.bible')).toBe('Библия');
    expect(i18n.t('bible.versesCount', { count: 1 })).toBe('1 стих');
    expect(i18n.t('bible.versesCount', { count: 2 })).toBe('2 стиха');
    expect(i18n.t('bible.versesCount', { count: 5 })).toBe('5 стихов');

    await i18n.setLanguage('en');
    expect(i18n.language()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(setTranslationMock).toHaveBeenLastCalledWith(PRIMENG_TRANSLATIONS.en);
    expect(i18n.t('nav.bible')).toBe('Bible');
    expect(i18n.t('bible.versesCount', { count: 1 })).toBe('1 verse');
    expect(i18n.t('bible.versesCount', { count: 3 })).toBe('3 verses');

    await i18n.setLanguage('ky');
    expect(i18n.language()).toBe('ky');
    expect(document.documentElement.lang).toBe('ky');
    expect(setTranslationMock).toHaveBeenLastCalledWith(PRIMENG_TRANSLATIONS.ky);
    expect(i18n.t('nav.bible')).toBe('Ыйык Китеп');

    await i18n.setLanguage('kk');
    expect(i18n.language()).toBe('kk');
    expect(document.documentElement.lang).toBe('kk');
    expect(setTranslationMock).toHaveBeenLastCalledWith(PRIMENG_TRANSLATIONS.kk);
    expect(i18n.t('nav.bible')).toBe('Киелі кітап');

    await i18n.setLanguage('ru');
    expect(i18n.language()).toBe('ru');
    expect(saveLanguageMock.mock.calls).toEqual([['en'], ['ky'], ['kk'], ['ru']]);
  });

  it('falls back to Russian for missing/empty values and returns key safely when absent', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.setLanguage('en');

    expect(i18n.t('non.existent.key')).toBe('non.existent.key');

    const originalTitle = TRANSLATIONS.en.nav.bible;
    try {
      (TRANSLATIONS.en.nav as { bible: string }).bible = '';
      expect(i18n.t('nav.bible')).toBe('Библия');
    } finally {
      (TRANSLATIONS.en.nav as { bible: string }).bible = originalTitle;
    }
  });

  it('separates loaded restore from user changes and prevents late load from overwriting user choice', async () => {
    const i18n = TestBed.inject(I18nService);
    expect(i18n.isReady()).toBe(false);

    const applied = i18n.applyLoadedLanguage('ky');
    expect(applied).toBe('ky');
    expect(i18n.language()).toBe('ky');
    expect(i18n.isReady()).toBe(true);
    expect(await i18n.whenReady()).toBe('ky');
    expect(saveLanguageMock).not.toHaveBeenCalled();

    // User switches language explicitly; subsequent late load must not overwrite it.
    await i18n.setLanguage('kk');
    expect(saveLanguageMock).toHaveBeenCalledTimes(1);
    expect(saveLanguageMock).toHaveBeenCalledWith('kk');

    const lateResult = i18n.applyLoadedLanguage('en');
    expect(lateResult).toBe('kk');
    expect(i18n.language()).toBe('kk');
    expect(saveLanguageMock).toHaveBeenCalledTimes(1);
  });

  it('applies cross-window storage events without writing back', () => {
    const i18n = TestBed.inject(I18nService);

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: LANGUAGE_STORAGE_KEY,
        newValue: 'kk',
      })
    );

    expect(i18n.language()).toBe('kk');
    expect(document.documentElement.lang).toBe('kk');
    expect(saveLanguageMock).not.toHaveBeenCalled();

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: LANGUAGE_STORAGE_KEY,
        newValue: 'unknown-code',
      })
    );

    expect(i18n.language()).toBe('ru');
    expect(saveLanguageMock).not.toHaveBeenCalled();
  });

  it('updates static TranslatePipe keys reactively in OnPush components', async () => {
    const fixture = TestBed.createComponent(TestTranslateHostComponent);
    fixture.detectChanges();

    const navEl = fixture.nativeElement.querySelector('[data-testid="nav"]');
    const countEl = fixture.nativeElement.querySelector('[data-testid="count"]');
    expect(navEl.textContent.trim()).toBe('Библия');
    expect(countEl.textContent.trim()).toBe('2 стиха');

    await fixture.componentInstance.i18n.setLanguage('en');
    fixture.detectChanges();

    expect(navEl.textContent.trim()).toBe('Bible');
    expect(countEl.textContent.trim()).toBe('2 verses');
  });
});
