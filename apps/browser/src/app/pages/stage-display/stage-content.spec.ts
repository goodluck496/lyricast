import { LyricForCasting, LyricTypeEnum } from '@lyri-cast/entities';
import { SongStartCastingPayload } from '@lyri-cast/song-store';
import { stageSongFrame, stageTextLines } from './stage-content';

const lyric = (id: string, texts: string[], start: number): LyricForCasting => ({
  songId: 'test', uniqId: id, sectionTitle: id, type: LyricTypeEnum.COUPLET,
  splitLinesCount: 1, lines: texts.map((text, index) => ({ text, index,
    globalSongIndex: start + index, rangeIndex: String(index) })),
});
const first = lyric('a_split_2', ['First<br>Second', 'Third<br>Fourth'], 0);
const second = lyric('b_split_1', ['Next A<br>Next B<br>Next C'], 2);
const process: SongStartCastingPayload = {
  song: { number: 1, title: 'Fixture', key: 'test', keySignature: '', author: '', meta: [],
    bookName: { fileKey: 'test', humanName: 'Test' },
    lyrics: [lyric('a', ['First<br>Second<br>Third<br>Fourth'], 0), lyric('b', ['Next A<br>Next B<br>Next C'], 1)] },
  lyrics: [first, second], currentLyric: first, fromIndex: 0,
};

describe('Stage content', () => {
  it('interprets line breaks, entities and nested markup without showing tags', () => {
    expect(stageTextLines(['<p><b>First</b>&nbsp;line<br/>Second &amp; third</p><script>bad()</script>']))
      .toEqual(['First line', 'Second & third']);
  });
  it('shows the current split part and previews the following part, including within the same verse', () => {
    const initial = stageSongFrame(process);
    expect(initial.current).toEqual(['First', 'Second']);
    expect(initial.next).toEqual(['Third', 'Fourth']);
    expect(initial.total).toBe(3);
    const frame = stageSongFrame(process, { index: 1, currentLyric: first });
    expect(frame.current).toEqual(['Third', 'Fourth']);
    expect(frame.next).toEqual(['Next A', 'Next B', 'Next C']);
    expect(frame.position).toBe(1);
    const next = stageSongFrame(process, { index: 2, currentLyric: second });
    expect(next.current).toEqual(['Next A', 'Next B', 'Next C']);
    expect(next.next).toEqual([]);
  });
  it('uses only the casting part when auto-wrap flattens its line breaks', () => {
    const flattened = { ...first, lines: first.lines.map(line => ({ ...line, text: line.text.replace(/<br>/g, ' ') })) };
    expect(stageSongFrame({ ...process, lyrics: [flattened, second] }).current)
      .toEqual(['First Second']);
  });
  it('starts directly from the selected part without restoring the entire verse', () => {
    expect(stageSongFrame({ ...process, fromIndex: 1 }).current).toEqual(['Third', 'Fourth']);
  });
  it('handles a chorus divided into multiple parts', () => {
    const chorus = { ...lyric('chorus_split_2', ['Chorus A<br>Chorus B', 'Chorus C<br>Chorus D'], 2), type: LyricTypeEnum.CHORUS };
    const data = { ...process, lyrics: [first, chorus] };
    const frame = stageSongFrame(data, { index: 2, currentLyric: chorus });
    expect(frame.current).toEqual(['Chorus A', 'Chorus B']);
    expect(frame.next).toEqual(['Chorus C', 'Chorus D']);
    expect(frame.total).toBe(4);
    expect(stageSongFrame(data, { index: 1, currentLyric: first }).current).toEqual(['Third', 'Fourth']);
  });
  it('ignores navigation left over from another song', () => {
    const frame = stageSongFrame(process, { index: 9, currentLyric: lyric('other', ['Other'], 9) });
    expect(frame.current).toEqual(['First', 'Second']);
  });
});
