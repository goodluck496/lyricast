import type { AppLanguage, AppTranslations } from './i18n.types';
import { EN_TRANSLATIONS } from './locales/en';
import { KK_TRANSLATIONS } from './locales/kk';
import { KY_TRANSLATIONS } from './locales/ky';
import { RU_TRANSLATIONS } from './locales/ru';

export * from './i18n.types';
export * from './locales/ru';
export * from './locales/en';
export * from './locales/ky';
export * from './locales/kk';
export * from './primeng-locales';

export const TRANSLATIONS: Record<AppLanguage, AppTranslations> = {
  ru: RU_TRANSLATIONS,
  en: EN_TRANSLATIONS,
  ky: KY_TRANSLATIONS,
  kk: KK_TRANSLATIONS,
};
