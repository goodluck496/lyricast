import {
  buildSongSearchKey,
  matchesSearchTokens,
  normalizeForSearch,
  tokenizeSearchQuery,
} from './search-normalization';

describe('search-normalization', () => {
  describe('normalizeForSearch', () => {
    it('lowercases text and replaces ё with е', () => {
      expect(normalizeForSearch('Всё Поёт Её Имя Ёлка')).toBe(
        'все поет ее имя елка'
      );
    });

    it('replaces punctuation, hyphens, dashes, quotes, and brackets with spaces', () => {
      expect(
        normalizeForSearch('Господь, «Спаситель-мой» — (Свет) [жизни] №1!')
      ).toBe('господь спаситель мой свет жизни 1');
    });

    it('collapses repeated separators, line breaks, NBSP, and NNBSP', () => {
      expect(
        normalizeForSearch(
          '  Господь,\r\n\tСпаситель\u00A0\u00A0мой!\u202F—\u202FАминь...  '
        )
      ).toBe('господь спаситель мой аминь');
    });

    it('preserves letters and digits across supported languages', () => {
      expect(normalizeForSearch('Psalm 23: Україна, Їжа, Grace 100%')).toBe(
        'psalm 23 україна їжа grace 100'
      );
    });

    it('folds Latin homoglyphs inside Cyrillic words and normalizes Kyrgyz fita to ө', () => {
      expect(
        normalizeForSearch('Сендей Aтa бaр бекен, Tынчтaнaмын ѳзүңѳ')
      ).toBe('сендей ата бар бекен тынчтанамын өзүңө');
      expect(normalizeForSearch('Өзүңө')).toBe('өзүңө');
    });

    it('returns empty string for empty or punctuation-only input', () => {
      expect(normalizeForSearch('')).toBe('');
      expect(normalizeForSearch('   \n\t\u00A0\u202F ')).toBe('');
      expect(normalizeForSearch(',,, — «» !?')).toBe('');
    });

    it('is idempotent', () => {
      const samples = [
        'Господь, Спаситель мой!',
        'Всё — во-время,\n«да»\u00A0123',
        '   ,,,   ',
        'Grace & Peace (Psalm 119)',
      ];

      for (const sample of samples) {
        const once = normalizeForSearch(sample);
        const twice = normalizeForSearch(once);
        expect(twice).toBe(once);
      }
    });
  });

  describe('tokenizeSearchQuery', () => {
    it('splits normalized query into non-empty tokens', () => {
      expect(tokenizeSearchQuery('  Господь,  Спаситель—мой! ')).toEqual([
        'господь',
        'спаситель',
        'мой',
      ]);
    });

    it('returns empty array for blank or punctuation-only query', () => {
      expect(tokenizeSearchQuery('')).toEqual([]);
      expect(tokenizeSearchQuery('   ')).toEqual([]);
      expect(tokenizeSearchQuery(',')).toEqual([]);
      expect(tokenizeSearchQuery('— , !')).toEqual([]);
    });
  });

  describe('matchesSearchTokens', () => {
    it('returns false for empty token list or empty terms', () => {
      expect(matchesSearchTokens('господь спаситель мой', [])).toBe(false);
      expect(matchesSearchTokens('господь спаситель мой', [''])).toBe(false);
    });

    it('matches when every token is present in normalized target', () => {
      expect(
        matchesSearchTokens('123 господь спаситель мой', ['господь', 'мой'])
      ).toBe(true);
      expect(
        matchesSearchTokens('123 господь спаситель мой', ['господь', 'мир'])
      ).toBe(false);
    });
  });

  describe('buildSongSearchKey', () => {
    it('builds normalized key from number, title, and lyrics lines', () => {
      expect(
        buildSongSearchKey({
          number: 42,
          title: 'Всё, что есть во мне',
          lyricsLines: ['Господь,', 'Спаситель мой!', null, undefined, ''],
        })
      ).toBe('42 все что есть во мне господь спаситель мой');
    });

    it('supports numeric zero and string number', () => {
      expect(
        buildSongSearchKey({
          number: 0,
          title: 'Вступление',
        })
      ).toBe('0 вступление');

      expect(
        buildSongSearchKey({
          number: '105',
          lyricsLines: ['Аллилуйя!'],
        })
      ).toBe('105 аллилуйя');
    });
  });
});
