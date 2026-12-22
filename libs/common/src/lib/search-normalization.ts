const SEARCH_SEPARATOR_REGEX = /[\p{P}\p{S}\s\u00A0\u202F]+/gu;
const CYRILLIC_SCRIPT_REGEX = /\p{Script=Cyrillic}/u;
const LATIN_SCRIPT_REGEX = /\p{Script=Latin}/u;
const LATIN_HOMOGLYPH_REGEX = /[AaBCcEeËëHhKkMmOoPpTtXxYy]/g;

const LATIN_TO_CYRILLIC_HOMOGLYPHS: Record<string, string> = {
  A: 'а',
  a: 'а',
  B: 'в',
  C: 'с',
  c: 'с',
  E: 'е',
  e: 'е',
  Ë: 'е',
  ë: 'е',
  H: 'н',
  h: 'н',
  K: 'к',
  k: 'к',
  M: 'м',
  m: 'м',
  O: 'о',
  o: 'о',
  P: 'р',
  p: 'р',
  T: 'т',
  t: 'т',
  X: 'х',
  x: 'х',
  Y: 'у',
  y: 'у',
};

function foldMixedScriptHomoglyphs(word: string): string {
  if (!CYRILLIC_SCRIPT_REGEX.test(word) || !LATIN_SCRIPT_REGEX.test(word)) {
    return word;
  }

  return word.replace(
    LATIN_HOMOGLYPH_REGEX,
    (ch) => LATIN_TO_CYRILLIC_HOMOGLYPHS[ch] ?? ch
  );
}

export interface BuildSongSearchKeyInput {
  number?: number | string | null;
  title?: string | null;
  lyricsLines?: Array<string | null | undefined>;
}

export function normalizeForSearch(value: string): string {
  if (!value) {
    return '';
  }

  const separated = value
    .normalize('NFC')
    .replace(/[Ѳѳ]/g, 'ө')
    .replace(SEARCH_SEPARATOR_REGEX, ' ')
    .trim();

  if (!separated) {
    return '';
  }

  return separated
    .split(' ')
    .map(foldMixedScriptHomoglyphs)
    .join(' ')
    .toLowerCase()
    .replace(/ё/g, 'е');
}

export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeForSearch(query);
  if (!normalized) {
    return [];
  }

  return normalized.split(' ');
}

export function matchesSearchTokens(
  normalizedTarget: string,
  tokens: readonly string[]
): boolean {
  if (tokens.length === 0) {
    return false;
  }

  const nonEmptyTokens = tokens.filter((token) => token.length > 0);
  if (nonEmptyTokens.length === 0) {
    return false;
  }

  return nonEmptyTokens.every((token) => normalizedTarget.includes(token));
}

export function buildSongSearchKey(input: BuildSongSearchKeyInput): string {
  const parts: string[] = [];

  if (input.number !== undefined && input.number !== null) {
    parts.push(String(input.number));
  }

  if (input.title) {
    parts.push(input.title);
  }

  if (Array.isArray(input.lyricsLines)) {
    for (const line of input.lyricsLines) {
      if (line) {
        parts.push(line);
      }
    }
  }

  return normalizeForSearch(parts.join(' '));
}
