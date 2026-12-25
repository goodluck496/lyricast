import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppLanguage, I18nService } from '@lyri-cast/common-browser';
import { BibleTranslateShort } from '@lyri-cast/entities';
import {
  normalizeBibleLanguage,
  resolveBibleTranslation,
} from './bible-translation-resolver';
import { BibleTranslationSelectionService } from './bible-translation-selection.service';

function makeTranslate(
  overrides: Partial<BibleTranslateShort> & { keyForSearch: string; lang: string }
): BibleTranslateShort {
  return {
    title: overrides.keyForSearch,
    sourceTitle: overrides.keyForSearch,
    version: '1',
    isDefault: false,
    isClassicBookOrder: true,
    ...overrides,
  };
}

describe('normalizeBibleLanguage', () => {
  it.each([
    ['ru', 'ru'],
    ['RU', 'ru'],
    ['ru-RU', 'ru'],
    ['ru_RU', 'ru'],
    ['rus', 'ru'],
    ['russian', 'ru'],
    ['Русский', 'ru'],
    ['en', 'en'],
    ['EN', 'en'],
    ['en-US', 'en'],
    ['en_GB', 'en'],
    ['eng', 'en'],
    ['English', 'en'],
    ['ky', 'ky'],
    ['KY', 'ky'],
    ['ky-KG', 'ky'],
    ['ky_KG', 'ky'],
    ['kir', 'ky'],
    ['kg', 'ky'],
    ['Кыргызча', 'ky'],
    ['kk', 'kk'],
    ['KK', 'kk'],
    ['kk-KZ', 'kk'],
    ['kk_KZ', 'kk'],
    ['kaz', 'kk'],
    ['kz', 'kk'],
    ['Қазақша', 'kk'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizeBibleLanguage(input)).toBe(expected);
  });

  it('returns null for empty or nullish values', () => {
    expect(normalizeBibleLanguage(null)).toBeNull();
    expect(normalizeBibleLanguage(undefined)).toBeNull();
    expect(normalizeBibleLanguage('   ')).toBeNull();
  });

  it('normalizes unknown locale tags to lowercase primary subtag', () => {
    expect(normalizeBibleLanguage('fr-FR')).toBe('fr');
    expect(normalizeBibleLanguage('de_DE')).toBe('de');
  });
});

describe('resolveBibleTranslation', () => {
  const ruNrt = makeTranslate({
    keyForSearch: 'nrt',
    title: 'Новый Русский Перевод',
    lang: 'ru-RU',
  });
  const ruSynodal = makeTranslate({
    keyForSearch: 'rst',
    title: 'Синодальный перевод',
    lang: 'rus',
  });
  const enKjv = makeTranslate({
    keyForSearch: 'kjv',
    title: 'King James Version',
    lang: 'en-US',
  });
  const enNivDefault = makeTranslate({
    keyForSearch: 'niv',
    title: 'New International Version',
    lang: 'eng',
    isDefault: true,
  });
  const kyBible = makeTranslate({
    keyForSearch: 'kyrgyz',
    title: 'Ыйык Китеп',
    lang: 'kg',
  });
  const kkBible = makeTranslate({
    keyForSearch: 'kazakh',
    title: 'Киелі Кітап',
    lang: 'kz',
  });

  it('returns null when catalog is empty', () => {
    expect(resolveBibleTranslation([], { preferredLocale: 'ru' })).toBeNull();
  });

  it('selects matching translation for each supported locale', () => {
    const catalog = [ruNrt, ruSynodal, enKjv, enNivDefault, kyBible, kkBible];

    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'ru' })?.keyForSearch
    ).toBe('rst');
    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'en' })?.keyForSearch
    ).toBe('niv');
    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'ky' })?.keyForSearch
    ).toBe('kyrgyz');
    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'kk' })?.keyForSearch
    ).toBe('kazakh');
  });

  it('prefers synodal translation over isDefault for ru locale', () => {
    const ruDefault = makeTranslate({
      keyForSearch: 'ru-default',
      title: 'Современный перевод',
      lang: 'ru',
      isDefault: true,
    });
    const catalog = [ruDefault, ruSynodal, enNivDefault];

    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'ru' })?.keyForSearch
    ).toBe('rst');
  });

  it('prefers isDefault within non-ru matching locale over first item', () => {
    const catalog = [enKjv, enNivDefault];

    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'en' })?.keyForSearch
    ).toBe('niv');
  });

  it('falls back to isDefault when no translation matches preferredLocale', () => {
    const catalog = [ruNrt, enNivDefault];

    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'ky' })?.keyForSearch
    ).toBe('niv');
  });

  it('falls back to synodal when neither locale match nor isDefault exists', () => {
    const catalog = [enKjv, ruNrt, ruSynodal];

    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'kk' })?.keyForSearch
    ).toBe('rst');
  });

  it('falls back to first item when no locale match, isDefault, or synodal exists', () => {
    const catalog = [enKjv, ruNrt];

    expect(
      resolveBibleTranslation(catalog, { preferredLocale: 'ky' })?.keyForSearch
    ).toBe('kjv');
  });

  it('preserves existing preferredKey when present in catalog', () => {
    const catalog = [ruSynodal, enKjv, kyBible];

    expect(
      resolveBibleTranslation(catalog, {
        preferredLocale: 'ky',
        preferredKey: 'kjv',
      })?.keyForSearch
    ).toBe('kjv');
  });

  it('falls back to locale resolution when preferredKey is missing from catalog', () => {
    const catalog = [ruSynodal, kyBible];

    expect(
      resolveBibleTranslation(catalog, {
        preferredLocale: 'ky',
        preferredKey: 'removed-translation',
      })?.keyForSearch
    ).toBe('kyrgyz');
  });
});

describe('BibleTranslationSelectionService', () => {
  const ruSynodal = makeTranslate({
    keyForSearch: 'rst',
    title: 'Синодальный перевод',
    lang: 'ru',
    isDefault: true,
  });
  const enKjv = makeTranslate({
    keyForSearch: 'kjv',
    title: 'KJV',
    lang: 'en-US',
  });
  const kyBible = makeTranslate({
    keyForSearch: 'kyrgyz',
    title: 'Ыйык Китеп',
    lang: 'ky-KG',
  });
  const kkBible = makeTranslate({
    keyForSearch: 'kazakh',
    title: 'Киелі Кітап',
    lang: 'kk-KZ',
  });

  function setup(initialLang: AppLanguage) {
    const langSignal = signal<AppLanguage>(initialLang);
    TestBed.configureTestingModule({
      providers: [
        BibleTranslationSelectionService,
        {
          provide: I18nService,
          useValue: {
            language: langSignal.asReadonly(),
          },
        },
      ],
    });

    return {
      service: TestBed.inject(BibleTranslationSelectionService),
      langSignal,
    };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('resolves translation according to active I18nService language', () => {
    const { service, langSignal } = setup('ky');
    const catalog = [ruSynodal, enKjv, kyBible, kkBible];

    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('kyrgyz');

    langSignal.set('kk');
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('kazakh');

    langSignal.set('en');
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('kjv');

    langSignal.set('ru');
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('rst');
  });

  it('keeps manual user selection within same locale and resets it on locale change', () => {
    const { service, langSignal } = setup('ky');
    const catalog = [ruSynodal, enKjv, kyBible];

    service.markManualSelection('kjv');
    expect(service.getManualSelectionKey()).toBe('kjv');
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('kjv');

    // Still on 'ky', manual selection falls back if removed from catalog
    expect(
      service.resolveTranslation([ruSynodal, kyBible])?.keyForSearch
    ).toBe('kyrgyz');

    // Switching locale resets manual selection and resolves for the new locale
    langSignal.set('ru');
    expect(service.getManualSelectionKey()).toBeNull();
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('rst');

    // Returning to 'ky' after 'ru' does not resurrect old manual selection
    langSignal.set('ky');
    expect(service.getManualSelectionKey()).toBeNull();
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('kyrgyz');
  });

  it('invalidates locale and clears manual selection across A -> B -> A transitions', () => {
    const { service, langSignal } = setup('ky');
    const catalog = [ruSynodal, enKjv, kyBible];

    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('kyrgyz');
    service.markManualSelection('kjv');
    expect(service.hasLocaleChanged('ky')).toBe(false);

    langSignal.set('ru');
    TestBed.flushEffects();
    langSignal.set('ky');
    TestBed.flushEffects();

    expect(service.getManualSelectionKey('ky')).toBeNull();
    expect(service.hasLocaleChanged('ky')).toBe(true);
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('kyrgyz');
    expect(service.hasLocaleChanged('ky')).toBe(false);
  });

  it('does not replay stale buffered locale from observeLanguage before flushEffects', () => {
    const { service, langSignal } = setup('ru');
    TestBed.flushEffects();

    langSignal.set('kk');

    const observed: string[] = [];
    const sub = service.observeLanguage().subscribe((lang) => {
      observed.push(lang);
    });

    expect(observed).toEqual(['kk']);

    TestBed.flushEffects();
    expect(observed).toEqual(['kk']);

    langSignal.set('en');
    TestBed.flushEffects();
    expect(observed).toEqual(['kk', 'en']);

    sub.unsubscribe();
  });

  it('respects explicit preferredKey: null without substituting manual selection', () => {
    const { service } = setup('ky');
    const catalog = [ruSynodal, enKjv, kyBible];

    service.markManualSelection('kjv');
    expect(
      service.resolveTranslation(catalog, { preferredKey: null })?.keyForSearch
    ).toBe('kyrgyz');
  });

  it('does not re-invalidate or wipe manual selection on flushEffects after sync resolve or observeLanguage callback', () => {
    const { service, langSignal } = setup('ru');
    const catalog = [ruSynodal, enKjv, kkBible];
    TestBed.flushEffects();

    // Case A: sync lang.set + resolveTranslation + markManualSelection before flushEffects
    langSignal.set('kk');
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('kazakh');
    service.markManualSelection('kjv');

    TestBed.flushEffects();

    expect(service.getManualSelectionKey('kk')).toBe('kjv');
    expect(service.hasLocaleChanged('kk')).toBe(false);

    // Case B: observeLanguage subscriber resolves on live locale change
    const sub = service.observeLanguage().subscribe((lang) => {
      service.resolveTranslation(catalog, {
        preferredLocale: lang,
        preferredKey: null,
      });
    });

    langSignal.set('en');
    TestBed.flushEffects();

    expect(service.hasLocaleChanged('en')).toBe(false);
    service.markManualSelection('rst');
    TestBed.flushEffects();
    expect(service.getManualSelectionKey('en')).toBe('rst');

    sub.unsubscribe();
  });

  it('works safely when optional I18nService is not provided', () => {
    TestBed.configureTestingModule({
      providers: [BibleTranslationSelectionService],
    });
    const service = TestBed.inject(BibleTranslationSelectionService);
    const catalog = [enKjv, ruSynodal];

    const observed: string[] = [];
    const sub = service.observeLanguage().subscribe((lang) => {
      observed.push(lang);
    });

    expect(observed).toEqual(['ru']);
    expect(service.resolveTranslation(catalog)?.keyForSearch).toBe('rst');

    sub.unsubscribe();
  });
});
