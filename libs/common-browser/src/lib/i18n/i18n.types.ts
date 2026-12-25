import { getLanguageFlagUrl } from '../helpers/flags.helper';

export const SUPPORTED_APP_LANGUAGES = ['ru', 'en', 'ky', 'kk'] as const;

export type AppLanguage = (typeof SUPPORTED_APP_LANGUAGES)[number];

export const DEFAULT_APP_LANGUAGE: AppLanguage = 'ru';

export const LANGUAGE_STORAGE_KEY = 'lyricast.lang';

export interface AppLanguageOption {
  readonly code: AppLanguage;
  readonly nativeLabel: string;
  readonly flagUrl?: string;
}

export const APP_LANGUAGE_OPTIONS: readonly AppLanguageOption[] = [
  {
    code: 'ru',
    nativeLabel: 'Русский',
    flagUrl: getLanguageFlagUrl('ru'),
  },
  {
    code: 'en',
    nativeLabel: 'English',
    flagUrl: getLanguageFlagUrl('en'),
  },
  {
    code: 'ky',
    nativeLabel: 'Кыргызча',
    flagUrl: getLanguageFlagUrl('ky'),
  },
  {
    code: 'kk',
    nativeLabel: 'Қазақша',
    flagUrl: getLanguageFlagUrl('kk'),
  },
];

export function isAppLanguage(value: unknown): value is AppLanguage {
  return (
    typeof value === 'string' &&
    SUPPORTED_APP_LANGUAGES.some((lang) => lang === value)
  );
}

export interface PluralForms {
  readonly one: string;
  readonly few?: string;
  readonly many?: string;
  readonly other: string;
}

export type TranslationLeaf = string | PluralForms;

export interface TranslationTree {
  readonly [key: string]: TranslationLeaf | TranslationTree;
}

export type TranslationParams = Readonly<Record<string, string | number>>;

export function isPluralForms(value: unknown): value is PluralForms {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  return (
    'one' in value &&
    typeof value.one === 'string' &&
    'other' in value &&
    typeof value.other === 'string'
  );
}

export type DeepTranslationShape<T> = T extends string
  ? string
  : T extends PluralForms
    ? PluralForms
    : { readonly [K in keyof T]: DeepTranslationShape<T[K]> };

export type DotPath<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends TranslationLeaf
    ? Prefix extends ''
      ? K
      : `${Prefix}.${K}`
    : DotPath<T[K], Prefix extends '' ? K : `${Prefix}.${K}`>;
}[keyof T & string];

export type { AppTranslations, TranslationKey } from './locales/ru';
