import { BibleBookType } from '@lyri-cast/entities';
import { bibleInitialState, selectOptionalBibleBooks, selectOptionalBibleTranslate } from '@lyri-cast/bible-store';

describe('Global search with lazy Bible store', () => {
  it('does not warn before registration and keeps an empty result stable', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const first = selectOptionalBibleBooks({});
      expect(first).toEqual([]);
      expect(selectOptionalBibleBooks({})).toBe(first);
      expect(selectOptionalBibleTranslate({})).toBeNull();
      expect(warn).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); }
  });
  it('provides actual books and translation after lazy state is registered', () => {
    const books = [{ number: 1, type: BibleBookType.Law, chapters: [], title: { short: 'Gen', full: 'Genesis' } }];
    const translate = { keyForSearch: 'test', title: 'Test', sourceTitle: 'Test', lang: 'en', version: '1', isDefault: false, isClassicBookOrder: true };
    const state = { Bible: { ...bibleInitialState, books, selectedTranslate: translate } };
    expect(selectOptionalBibleBooks(state)).toBe(books);
    expect(selectOptionalBibleTranslate(state)).toBe(translate);
    expect(selectOptionalBibleBooks({ ...state })).toBe(books);
    expect(selectOptionalBibleBooks({})).toEqual([]);
  });
});
