import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HttpService } from '@nestjs/axios';
import { ISongBookHeader, LyricLine, LyricTypeEnum } from '@lyri-cast/entities';
import { SongsService } from './songs.service';

type RawLyric = {
  songId: string;
  uniqId: string;
  sectionTitle: string;
  type: LyricTypeEnum;
  splitLinesCount: number;
  lines: string[] | LyricLine[];
  search?: string;
};

type RawSong = {
  number: number;
  title: string;
  key: string;
  keySignature: string;
  author: string;
  meta: string[];
  lyrics: RawLyric[];
  search?: string;
  bookName: {
    fileKey: string;
    humanName: string;
  };
};

type RawSongBook = {
  header: ISongBookHeader;
  songs: RawSong[];
};

describe('SongsService search regression', () => {
  const bookKey = 'test_book';
  let tempRoot: string;
  let originalAssetsPath: string | undefined;
  let originalUserAssetsPath: string | undefined;
  let service: SongsService;

  const fixtureBook: RawSongBook = {
    header: {
      number: '1',
      title: 'Тестовый сборник',
      author: 'Тест',
      updatedAt: '2026-01-01',
      bookKey,
      disabled: false,
    },
    songs: [
      {
        number: 101,
        title: 'Хвала Творцу',
        key: 'C',
        keySignature: 'C',
        author: 'Автор 1',
        meta: [],
        bookName: {
          fileKey: bookKey,
          humanName: 'Тестовый сборник',
        },
        lyrics: [
          {
            songId: '101',
            uniqId: '101-1',
            sectionTitle: 'Куплет 1',
            type: LyricTypeEnum.COUPLET,
            splitLinesCount: 0,
            lines: ['Господь,', 'Спаситель мой!', 'Я пою Тебе'],
          },
        ],
      },
      {
        number: 202,
        title: 'Всё отдаю Тебе',
        key: 'G',
        keySignature: 'G',
        author: 'Автор 2',
        meta: [],
        search: 'устаревший ключ песни',
        bookName: {
          fileKey: bookKey,
          humanName: 'Тестовый сборник',
        },
        lyrics: [
          {
            songId: '202',
            uniqId: '202-1',
            sectionTitle: 'Куплет 1',
            type: LyricTypeEnum.COUPLET,
            splitLinesCount: 0,
            search: 'устаревший ключ куплета',
            lines: [
              {
                rangeIndex: '0-0',
                index: 0,
                globalSongIndex: 0,
                text: 'Всё сердце моё поёт',
                search: 'устаревший ключ строки',
              },
              {
                rangeIndex: '1-1',
                index: 1,
                globalSongIndex: 1,
                text: 'Во славу Твою',
              },
            ],
          },
          {
            songId: '202',
            uniqId: '202-2',
            sectionTitle: 'Куплет 2',
            type: LyricTypeEnum.COUPLET,
            splitLinesCount: 0,
            lines: [
              {
                rangeIndex: '0-0',
                index: 0,
                globalSongIndex: 2,
                text: 'Радость, и мир — навсегда!',
              },
              {
                rangeIndex: '1-1',
                index: 1,
                globalSongIndex: 3,
                text: 'Пою Тебе, Господь',
              },
            ],
          },
        ],
      },
      {
        number: 303,
        title: 'Утренняя заря',
        key: 'D',
        keySignature: 'D',
        author: 'Автор 3',
        meta: [],
        bookName: {
          fileKey: bookKey,
          humanName: 'Тестовый сборник',
        },
        lyrics: [
          {
            songId: '303',
            uniqId: '303-1',
            sectionTitle: 'Куплет 1',
            type: LyricTypeEnum.COUPLET,
            splitLinesCount: 0,
            lines: ['Новый день приходит', 'Мир душе даёт'],
          },
        ],
      },
    ],
  };

  beforeEach(() => {
    originalAssetsPath = process.env['assetsPath'];
    originalUserAssetsPath = process.env['USER_ASSETS_PATH'];

    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lyricast-songs-domain-'));
    const songsDir = path.join(tempRoot, 'complete-jsons', 'songs');
    fs.mkdirSync(songsDir, { recursive: true });
    fs.writeFileSync(
      path.join(songsDir, `${bookKey}.songs.json`),
      JSON.stringify(fixtureBook, null, 2),
      'utf8'
    );

    process.env['assetsPath'] = tempRoot;
    delete process.env['USER_ASSETS_PATH'];

    service = new SongsService(new HttpService());
  });

  afterEach(() => {
    if (originalAssetsPath === undefined) {
      delete process.env['assetsPath'];
    } else {
      process.env['assetsPath'] = originalAssetsPath;
    }

    if (originalUserAssetsPath === undefined) {
      delete process.env['USER_ASSETS_PATH'];
    } else {
      process.env['USER_ASSETS_PATH'] = originalUserAssetsPath;
    }

    if (tempRoot) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('reads both string[] and LyricLine[] line formats via readBook', () => {
    const book = service.readBook(bookKey);
    expect(book).not.toBeNull();
    expect(book?.songs).toHaveLength(3);

    const stringLinesSong = book?.songs.find((song) => song.number === 101);
    expect(stringLinesSong?.lyrics[0].lines.map((line) => line.text)).toEqual([
      'Господь,',
      'Спаситель мой!',
      'Я пою Тебе',
    ]);

    const objectLinesSong = book?.songs.find((song) => song.number === 202);
    expect(objectLinesSong?.lyrics[0].lines.map((line) => line.text)).toEqual([
      'Всё сердце моё поёт',
      'Во славу Твою',
    ]);
  });

  it('finds song across punctuation and adjacent line breaks and builds search snippet', () => {
    const matches = service.findSongByText(bookKey, 'Господь Спаситель мой');
    expect(matches.map((song) => song.number)).toEqual([101]);

    const searchSong = service.convertToSearchSong(
      matches[0],
      'Господь Спаситель мой'
    );
    expect(searchSong.inlineContent).toContain('Господь,');
    expect(searchSong.inlineContent).toContain('Спаситель мой!');
  });

  it('treats е and ё as equivalent in findSongByText and convertToSearchSong', () => {
    const byYe = service.findSongByText(bookKey, 'все сердце мое поет');
    const byYo = service.findSongByText(bookKey, 'всё сердце моё поёт');

    expect(byYe.map((song) => song.number)).toEqual([202]);
    expect(byYo.map((song) => song.number)).toEqual([202]);

    const searchSong = service.convertToSearchSong(byYe[0], 'все сердце');
    expect(searchSong.inlineContent).toContain('Всё сердце моё поёт');
  });

  it('finds song when match exists only in title', () => {
    const matches = service.findSongByText(bookKey, 'Утренняя заря');
    expect(matches.map((song) => song.number)).toEqual([303]);

    const searchSong = service.convertToSearchSong(matches[0], 'Утренняя заря');
    expect(searchSong.number).toBe(303);
    expect(searchSong.title).toBe('Утренняя заря');
  });

  it('finds song by number', () => {
    const matches = service.findSongByText(bookKey, '303');
    expect(matches.map((song) => song.number)).toEqual([303]);
  });

  it('returns empty results for punctuation-only query', () => {
    const matches = service.findSongByText(bookKey, ',');
    expect(matches).toEqual([]);
  });

  it('precomputes search keys in memory for both line formats, recomputes stale search, uses cache, and keeps file byte-identical', () => {
    const filePath = path.join(
      tempRoot,
      'complete-jsons',
      'songs',
      `${bookKey}.songs.json`
    );
    const beforeBytes = fs.readFileSync(filePath);

    const firstRead = service.readBook(bookKey);
    const secondRead = service.readBook(bookKey);

    expect(firstRead).not.toBeNull();
    expect(secondRead).toBe(firstRead);

    const stringLinesSong = firstRead?.songs.find((song) => song.number === 101);
    expect(stringLinesSong?.search).toBe(
      '101 хвала творцу господь спаситель мой я пою тебе'
    );
    expect(stringLinesSong?.lyrics[0].search).toBe(
      'господь спаситель мой я пою тебе'
    );
    expect(stringLinesSong?.lyrics[0].lines.map((line) => line.search)).toEqual([
      'господь',
      'спаситель мой',
      'я пою тебе',
    ]);

    const objectLinesSong = firstRead?.songs.find((song) => song.number === 202);
    expect(objectLinesSong?.search).toBe(
      '202 все отдаю тебе все сердце мое поет во славу твою радость и мир навсегда пою тебе господь'
    );
    expect(objectLinesSong?.lyrics[0].search).toBe(
      'все сердце мое поет во славу твою'
    );
    expect(objectLinesSong?.lyrics[0].lines[0].search).toBe(
      'все сердце мое поет'
    );
    expect(objectLinesSong?.lyrics[0].lines[0].rangeIndex).toBe('0-0');
    expect(objectLinesSong?.lyrics[0].lines[0].text).toBe(
      'Всё сердце моё поёт'
    );

    const afterBytes = fs.readFileSync(filePath);
    expect(afterBytes.equals(beforeBytes)).toBe(true);

    service.bookCache = {};
    const rereadAfterReset = service.readBook(bookKey);
    expect(rereadAfterReset).toEqual(firstRead);
  });

  it('supports substring number search and preserves song order', () => {
    const byNumberSubstring = service.findSongByText(bookKey, '30');
    expect(byNumberSubstring.map((song) => song.number)).toEqual([303]);

    const multipleMatches = service.findSongByText(bookKey, 'пою Тебе');
    expect(multipleMatches.map((song) => song.number)).toEqual([101, 202]);
  });

  it('prefers a couplet containing all tokens and joins distributed couplets in order with separator', () => {
    const book = service.readBook(bookKey);
    const song202 = book?.songs.find((song) => song.number === 202);
    expect(song202).toBeDefined();
    if (!song202) {
      return;
    }

    const singleCoupletMatch = service.convertToSearchSong(
      song202,
      'радость мир навсегда'
    );
    expect(singleCoupletMatch.inlineContent).toBe(
      'Радость, и мир — навсегда! Пою Тебе, Господь'
    );

    const songWithPartialAndFullCouplet = {
      ...song202,
      lyrics: [
        {
          ...song202.lyrics[0],
          uniqId: 'partial-1',
          lines: [
            {
              rangeIndex: '0-0',
              index: 0,
              globalSongIndex: 0,
              text: 'Славь, душа, Господа',
              search: 'славь душа господа',
            },
          ],
          search: 'славь душа господа',
        },
        {
          ...song202.lyrics[1],
          uniqId: 'full-2',
          lines: [
            {
              rangeIndex: '0-0',
              index: 0,
              globalSongIndex: 1,
              text: 'Славь, душа, и пой ему!',
              search: 'славь душа и пой ему',
            },
          ],
          search: 'славь душа и пой ему',
        },
      ],
    };
    const preferredFullMatch = service.convertToSearchSong(
      songWithPartialAndFullCouplet,
      'славь пой'
    );
    expect(preferredFullMatch.inlineContent).toBe('Славь, душа, и пой ему!');

    const distributedMatch = service.convertToSearchSong(
      song202,
      'сердце навсегда'
    );
    expect(distributedMatch.inlineContent).toContain('Всё сердце моё поёт');
    expect(distributedMatch.inlineContent).toContain('Радость, и мир — навсегда!');
    expect(distributedMatch.inlineContent.indexOf('Всё сердце моё поёт')).toBeLessThan(
      distributedMatch.inlineContent.indexOf('Радость, и мир — навсегда!')
    );
    expect(distributedMatch.inlineContent).toContain(' / ');
    expect(distributedMatch.inlineContent).not.toMatch(/<[^>]+>/);
  });

  it('returns empty inlineContent when match is only in title or number', () => {
    const book = service.readBook(bookKey);
    const song303 = book?.songs.find((song) => song.number === 303);
    expect(song303).toBeDefined();
    if (!song303) {
      return;
    }

    expect(service.convertToSearchSong(song303, 'Утренняя заря').inlineContent).toBe(
      ''
    );
    expect(service.convertToSearchSong(song303, '303').inlineContent).toBe('');
  });

  it('finds Kyrgyz song #183 with Latin homoglyphs by "Сендей ", "Сендей Ата", and "Сендей Ата " (cold and warm cache)', () => {
    const kgzBookKey = 'kgz-homoglyph-book';
    const kgzBook = {
      header: {
        number: 2,
        title: 'Новый кыргызский сборник',
        bookKey: kgzBookKey,
        disabled: false,
      },
      songs: [
        {
          number: 183,
          title: 'Сендей Aтa бaр бекен бул жерде,',
          songKey: 'kgz-183',
          bookName: {
            fileKey: kgzBookKey,
            humanName: 'Новый кыргызский сборник',
          },
          lyrics: [
            {
              songId: 183,
              uniqId: '183-1',
              sectionTitle: 'Куплет 1',
              type: LyricTypeEnum.COUPLET,
              splitLinesCount: 4,
              lines: [
                {
                  index: 0,
                  globalSongIndex: 0,
                  rangeIndex: '0-0',
                  text: 'Сендей Aтa бaр бекен бул жерде,',
                },
                {
                  index: 1,
                  globalSongIndex: 1,
                  rangeIndex: '1-1',
                  text: 'Tынчтaнaмын ѳзүңѳ келгенде.',
                },
              ],
            },
          ],
        },
      ],
    };

    const kgzSongsDir = path.join(tempRoot, 'complete-jsons', 'songs');
    fs.writeFileSync(
      path.join(kgzSongsDir, `${kgzBookKey}.songs.json`),
      JSON.stringify(kgzBook, null, 2),
      'utf8'
    );

    // Cold cache
    const cold1 = service.findSongByText(kgzBookKey, 'Сендей ');
    expect(cold1.map((s) => s.number)).toEqual([183]);

    // Warm cache
    const warm1 = service.findSongByText(kgzBookKey, 'Сендей Ата');
    const warm2 = service.findSongByText(kgzBookKey, 'Сендей Ата ');
    const warmFita = service.findSongByText(kgzBookKey, 'тынчтанамын өзүңө');

    expect(warm1.map((s) => s.number)).toEqual([183]);
    expect(warm2.map((s) => s.number)).toEqual([183]);
    expect(warmFita.map((s) => s.number)).toEqual([183]);

    const dto = service.convertToSearchSong(warm1[0], 'Сендей Ата');
    expect(dto.number).toBe(183);
    expect(dto.title).toBe('Сендей Aтa бaр бекен бул жерде,');
    expect(dto.inlineContent).toContain('Сендей Aтa бaр бекен бул жерде,');
  });
});
