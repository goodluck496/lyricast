import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  BibleBookType,
  BibleTranslate,
  BibleVerse,
} from '@lyri-cast/entities';
import { BibleByFilesService } from './bible-by-files.service';

describe('BibleByFilesService searchInContent', () => {
  const translateKey = 'test_bible';
  let tempRoot: string;
  let originalAssetsPath: string | undefined;
  let originalUserAssetsPath: string | undefined;
  let service: BibleByFilesService;

  const makeVerse = (
    id: number,
    number: number,
    text: string,
    bookId = 1,
    chapterId = 1
  ): BibleVerse => ({
    id,
    contentType: 'line',
    number,
    text,
    chapterId,
    bookId,
    path: [String(bookId), String(chapterId), String(number)],
  });

  const createFixtureTranslate = (): BibleTranslate => ({
    keyForSearch: translateKey,
    title: 'Test Bible',
    sourceTitle: 'Test Bible',
    lang: 'ru',
    version: '1.0.0',
    isDefault: true,
    isClassicBookOrder: true,
    books: [
      {
        number: 1,
        type: BibleBookType.Law,
        title: { short: 'Быт.', full: 'Бытие' },
        chapters: [
          {
            number: 1,
            title: 'Глава 1',
            bookId: 1,
            subsections: [
              {
                heading: 'Секция с ведущим пустым элементом',
                bookId: 1,
                chapterId: 1,
                content: [
                  makeVerse(10, 1, '   , ... !   '),
                  makeVerse(11, 2, 'В начале сотворил Бог небо и землю.'),
                ],
              },
              {
                heading: 'Секция со стыком, пунктуацией и ё/е',
                bookId: 1,
                chapterId: 1,
                content: [
                  makeVerse(20, 3, 'Господь,\u00A0  —  '),
                  makeVerse(21, 4, '   «...»   '),
                  makeVerse(22, 5, 'всё   видит и бережёт!'),
                ],
              },
              {
                heading: 'Секция для проверки fallback по отдельным словам',
                bookId: 1,
                chapterId: 1,
                content: [
                  makeVerse(30, 6, 'Придёт день светлый'),
                  makeVerse(31, 7, 'И мир наполнит сердце'),
                ],
              },
            ],
          },
        ],
      },
    ],
  });

  beforeEach(() => {
    originalAssetsPath = process.env['assetsPath'];
    originalUserAssetsPath = process.env['USER_ASSETS_PATH'];

    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lyricast-bible-test-'));
    const biblesDir = path.join(tempRoot, 'complete-jsons', 'bibles');
    fs.mkdirSync(biblesDir, { recursive: true });
    fs.writeFileSync(
      path.join(biblesDir, 'test.bible.json'),
      JSON.stringify(createFixtureTranslate()),
      'utf8'
    );

    process.env['assetsPath'] = tempRoot;
    process.env['USER_ASSETS_PATH'] = tempRoot;

    service = new BibleByFilesService();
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

    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('возвращает корректный стих при пустом после нормализации первом элементе секции', () => {
    const result = service.searchInContent(translateKey, 'в начале');

    expect(result.sections).toHaveLength(1);
    expect(result.sections[0].content.id).toBe(11);
    expect(result.sections[0].content.text).toBe(
      'В начале сотворил Бог небо и землю.'
    );
  });

  it('корректно находит совпадение на стыке элементов с пунктуацией, повторными пробелами и пустым промежуточным элементом', () => {
    const crossBoundary = service.searchInContent(translateKey, 'Господь все');

    expect(crossBoundary.sections).toHaveLength(1);
    expect(crossBoundary.sections[0].content.id).toBe(20);
    expect(crossBoundary.sections[0].content.text).toBe('Господь,\u00A0  —  ');

    const secondVerse = service.searchInContent(translateKey, 'все видит');

    expect(secondVerse.sections).toHaveLength(1);
    expect(secondVerse.sections[0].content.id).toBe(22);
    expect(secondVerse.sections[0].content.text).toBe(
      'всё   видит и бережёт!'
    );
  });

  it('считает буквы е и ё эквивалентными в фразовом поиске и в поиске по отдельным словам', () => {
    const phraseWithYo = service.searchInContent(translateKey, 'всё видит');
    expect(phraseWithYo.sections).toHaveLength(1);
    expect(phraseWithYo.sections[0].content.id).toBe(22);

    const singleWordFallback = service.searchInContent(
      translateKey,
      'придет сердце'
    );
    expect(singleWordFallback.sections).toHaveLength(2);
    expect(singleWordFallback.sections.map((s) => s.content.id).sort()).toEqual(
      [30, 31]
    );
    const verse30 = singleWordFallback.sections.find(
      (s) => s.content.id === 30
    );
    expect(verse30?.content.text).toBe('Придёт день светлый');
  });

  it('возвращает пустой список для запроса из пробелов и пунктуации', () => {
    const result = service.searchInContent(translateKey, '  — , ! «» ');
    expect(result.sections).toEqual([]);
  });
});
