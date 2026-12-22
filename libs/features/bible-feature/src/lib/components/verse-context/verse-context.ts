import { BibleVerse, BibleVerseForCasting } from '@lyri-cast/entities';

export type ContextVerse = Pick<
  BibleVerse,
  'number' | 'bookId' | 'chapterId'
> & {
  text: BibleVerse['text'] | BibleVerseForCasting['text'];
};

export function findContextVerse(
  verses: readonly ContextVerse[],
  number: number,
  bookId: number | null,
  chapterId: number | null,
  offset: -1 | 1
): ContextVerse | undefined {
  return verses.find(
    (v) =>
      v.number === number + offset &&
      v.bookId === bookId &&
      v.chapterId === chapterId
  );
}

export function contextText(verse: ContextVerse | undefined): string {
  return verse
    ? typeof verse.text === 'string'
      ? verse.text
      : verse.text.join(' ')
    : '';
}
