import { findLanguage } from '@lyri-cast/common-browser';
import { BibleTranslateShort } from '@lyri-cast/entities';

export interface ResolveBibleTranslationOptions {
  readonly preferredLocale?: string | null;
  readonly preferredKey?: string | null;
}

export function normalizeBibleLanguage(
  lang: string | null | undefined
): string | null {
  if (!lang) {
    return null;
  }

  const trimmed = lang.trim();
  if (!trimmed) {
    return null;
  }

  const directMatch = findLanguage(trimmed);
  if (directMatch) {
    return directMatch.code.toLowerCase();
  }

  const normalized = trimmed.toLowerCase().replace(/_/g, '-');
  const primarySubtag = normalized.split('-')[0]?.trim();
  if (!primarySubtag) {
    return null;
  }

  const subtagMatch = findLanguage(primarySubtag);
  if (subtagMatch) {
    return subtagMatch.code.toLowerCase();
  }

  return primarySubtag;
}

function isSynodalTranslation(translate: BibleTranslateShort): boolean {
  const haystack = [
    translate.keyForSearch,
    translate.title,
    translate.sourceTitle,
  ]
    .filter((part): part is string => typeof part === 'string' && part.length > 0)
    .join(' ')
    .toLowerCase();

  return (
    haystack.includes('rst') ||
    haystack.includes('synodal') ||
    haystack.includes('синодальн')
  );
}

function pickPreferredFromSubset(
  subset: readonly BibleTranslateShort[],
  normalizedLocale: string | null
): BibleTranslateShort | null {
  if (!subset.length) {
    return null;
  }

  if (normalizedLocale === 'ru') {
    const synodalCandidate = subset.find(isSynodalTranslation);
    if (synodalCandidate) {
      return synodalCandidate;
    }
  }

  const defaultCandidate = subset.find((item) => item.isDefault);
  if (defaultCandidate) {
    return defaultCandidate;
  }

  if (normalizedLocale === null) {
    const synodalCandidate = subset.find(isSynodalTranslation);
    if (synodalCandidate) {
      return synodalCandidate;
    }
  }

  return subset[0] ?? null;
}

export function resolveBibleTranslation(
  translates: readonly BibleTranslateShort[],
  options: ResolveBibleTranslationOptions = {}
): BibleTranslateShort | null {
  if (!translates.length) {
    return null;
  }

  if (options.preferredKey) {
    const existing = translates.find(
      (item) => item.keyForSearch === options.preferredKey
    );
    if (existing) {
      return existing;
    }
  }

  const normalizedLocale = normalizeBibleLanguage(options.preferredLocale);
  if (normalizedLocale) {
    const localeMatches = translates.filter(
      (item) => normalizeBibleLanguage(item.lang) === normalizedLocale
    );
    const matched = pickPreferredFromSubset(localeMatches, normalizedLocale);
    if (matched) {
      return matched;
    }
  }

  return pickPreferredFromSubset(translates, null);
}
