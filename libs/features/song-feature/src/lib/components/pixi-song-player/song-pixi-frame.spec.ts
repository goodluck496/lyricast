import { isSongRendererRoute } from '@lyri-cast/common-browser';
import { LyricForCasting, LyricTypeEnum } from '@lyri-cast/entities';
import { SongStartCastingPayload } from '@lyri-cast/song-store';
import { songFrame, songHtmlToText, songProgress } from './song-pixi-frame';

const lyric: LyricForCasting = {
  songId: '1',
  uniqId: 'first',
  sectionTitle: 'Куплет 1',
  type: LyricTypeEnum.COUPLET,
  splitLinesCount: 2,
  lines: [0, 1].map((index) => ({
    rangeIndex: String(index),
    index,
    globalSongIndex: index,
    text: `Block ${index}`,
  })),
};
const process: SongStartCastingPayload = {
  currentLyric: lyric,
  lyrics: [lyric],
  fromIndex: 1,
  song: {
    number: 1,
    title: 'Song',
    key: 'one',
    keySignature: '',
    author: '',
    meta: [],
    lyrics: [lyric],
    bookName: { fileKey: 'test', humanName: 'Test' },
  },
};

describe('Pixi song frame selection', () => {
  it('selects the same split block as the HTML casting index', () => {
    expect(songFrame(process, null)).toEqual({
      text: 'Block 1',
      title: 'Куплет 1',
      index: 1,
    });
    expect(songFrame(process, { currentLyric: lyric, index: 0 }).text).toBe(
      'Block 0'
    );
  });
  it('ignores navigation from a previous song and clears a stopped process', () => {
    expect(
      songFrame(process, {
        currentLyric: { ...lyric, uniqId: 'other' },
        index: 0,
      }).text
    ).toBe('Block 1');
    expect(songFrame(null, { currentLyric: lyric, index: 0 }).text).toBe('');
  });
  it('preserves explicit line breaks, entities and Unicode without displaying HTML tags', () => {
    expect(songHtmlToText('<b>Слава &amp; мир</b><br>Кудай&nbsp;жакшы')).toBe(
      'Слава & мир\nКудай жакшы'
    );
    expect(songHtmlToText('<div>Первая</div><p>Вторая</p>')).toBe(
      'Первая\nВторая'
    );
  });
});

describe('Song renderer route isolation', () => {
  const html = { pixi: false, castingFeaturePath: 'songs-feature' };
  const pixi = { pixi: true, castingFeaturePath: 'songs-feature/pixi' };
  it('allows only the active renderer to forward actions', () => {
    expect(isSongRendererRoute('/main/songs-feature/songs', html)).toBe(true);
    expect(isSongRendererRoute('/main/songs-feature/songs', pixi)).toBe(false);
    expect(
      isSongRendererRoute('/main/songs-feature/pixi/songs?test=1', pixi)
    ).toBe(true);
    expect(isSongRendererRoute('/main/songs-feature/pixi/songs', html)).toBe(
      false
    );
    expect(isSongRendererRoute('/main/bible-feature/bible', html)).toBe(false);
  });
});

describe('Song progress', () => {
  it('counts split blocks and follows navigation in both directions', () => {
    const repeated = { ...lyric, uniqId: 'repeat', lines: lyric.lines.map((line, i) => ({ ...line, globalSongIndex: 10 + i })) };
    expect(songProgress([lyric, repeated], 0)).toBe(0.25);
    expect(songProgress([lyric, repeated], 10)).toBe(0.75);
    expect(songProgress([lyric, repeated], 11)).toBe(1);
    expect(songProgress([lyric, repeated], 1)).toBe(0.5);
  });
  it('does not show progress without a selected block', () => {
    expect(songProgress([], 0)).toBe(0);
    expect(songProgress([lyric], null)).toBe(0);
    expect(songProgress([lyric], 999)).toBe(0);
  });
});
