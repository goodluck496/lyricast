import { HighlighterPipe } from './highlighter.pipe';

describe('HighlighterPipe', () => {
  let pipe: HighlighterPipe;

  beforeEach(() => {
    pipe = new HighlighterPipe();
  });

  describe("режим 'song'", () => {
    it('подсвечивает совпадения с запятыми и сохраняет исходную пунктуацию', () => {
      const result = pipe.transform(
        'Господь, Спаситель мой!',
        'господь спаситель',
        150,
        'song'
      );

      expect(result).toBe(
        '<span class="highlighted-text">Господь</span>, <span class="highlighted-text">Спаситель</span> мой!'
      );
    });

    it('игнорирует пунктуацию в поисковом запросе и сохраняет пунктуацию исходного текста', () => {
      const result = pipe.transform(
        'Господь, Спаситель мой!',
        'господь, спаситель!',
        150,
        'song'
      );

      expect(result).toBe(
        '<span class="highlighted-text">Господь</span>, <span class="highlighted-text">Спаситель</span> мой!'
      );
    });

    it('подсвечивает "всё" по запросу "все"', () => {
      const result = pipe.transform('Ты всё для меня', 'все', 150, 'song');

      expect(result).toBe(
        'Ты <span class="highlighted-text">всё</span> для меня'
      );
    });

    it('подсвечивает "все" по запросу "всё" с сохранением регистра', () => {
      const result = pipe.transform('Все народы поют', 'всё', 150, 'song');

      expect(result).toBe(
        '<span class="highlighted-text">Все</span> народы поют'
      );
    });

    it('подсвечивает заглавную "Ё" по запросу с "е"', () => {
      const result = pipe.transform('Ёлка и ель', 'елка', 150, 'song');

      expect(result).toBe(
        '<span class="highlighted-text">Ёлка</span> и ель'
      );
    });

    it('подсвечивает слова с пунктуацией и е/ё в одном запросе', () => {
      const result = pipe.transform(
        'Господь, всё в Твоих руках!',
        'господь все',
        150,
        'song'
      );

      expect(result).toBe(
        '<span class="highlighted-text">Господь</span>, <span class="highlighted-text">всё</span> в Твоих руках!'
      );
    });

    it('возвращает исходный текст, если запрос состоит только из пунктуации', () => {
      const text = 'Господь, Спаситель мой!';
      expect(pipe.transform(text, ', ! —', 150, 'song')).toBe(text);
    });

    it('подсвечивает смешанные кириллические/латинские гомоглифы и кыргызскую ѳ/ө', () => {
      const result = pipe.transform(
        'Сендей Aтa бaр бекен, Tынчтaнaмын ѳзүңѳ',
        'Сендей Ата',
        150,
        'song'
      );

      expect(result).toBe(
        '<span class="highlighted-text">Сендей</span> <span class="highlighted-text">Aтa</span> бaр бекен, Tынчтaнaмын ѳзүңѳ'
      );

      const fitaResult = pipe.transform(
        'Tынчтaнaмын ѳзүңѳ келгенде',
        'өзүңө',
        150,
        'song'
      );
      expect(fitaResult).toBe(
        'Tынчтaнaмын <span class="highlighted-text">ѳзүңѳ</span> келгенде'
      );
    });

    it('сохраняет спецсимволы <, >, & в тексте песни как обычный текст', () => {
      const result = pipe.transform(
        'A < B & C > D — Господь мой',
        'господь',
        150,
        'song'
      );

      const container = document.createElement('div');
      container.innerHTML = result;
      expect(container.textContent).toBe('A < B & C > D — Господь мой');
      expect(container.querySelector('.highlighted-text')?.textContent).toBe(
        'Господь'
      );
    });
  });

  describe('обрезка фрагмента вокруг совпадения и режим bible', () => {
    const parseHtml = (html: string) => {
      const el = document.createElement('div');
      el.innerHTML = html;
      return {
        text: el.textContent ?? '',
        highlights: Array.from(el.querySelectorAll('.highlighted-text')).map(
          (node) => node.textContent ?? ''
        ),
      };
    };

    it('реально обрезает префикс при совпадении в конце строки и добавляет … только слева', () => {
      const text =
        'Очень длинное вступление с множеством слов в самом начале строки, а в конце — Спаситель!';
      const result = pipe.transform(text, 'Спаситель', 30, 'song');
      const parsed = parseHtml(result);

      expect(parsed.text.startsWith('…')).toBe(true);
      expect(parsed.text.endsWith('…')).toBe(false);
      expect(parsed.text).not.toContain('Очень длинное вступление');
      expect(parsed.text).toContain('Спаситель!');
      expect(parsed.highlights).toEqual(['Спаситель']);
    });

    it('обрезает суффикс при совпадении в начале строки и добавляет … только справа', () => {
      const text =
        'Господь ведет меня по длинному пути, который продолжается далеко за пределы окна';
      const result = pipe.transform(text, 'Господь', 30, 'song');
      const parsed = parseHtml(result);

      expect(parsed.text.startsWith('…')).toBe(false);
      expect(parsed.text.endsWith('…')).toBe(true);
      expect(parsed.text).not.toContain('за пределы окна');
      expect(parsed.highlights).toEqual(['Господь']);
    });

    it('обрезает обе стороны при совпадении в середине длинной строки', () => {
      const text =
        'Начальный фрагмент текста до середины — Благодать и истина — завершающий фрагмент текста после середины';
      const result = pipe.transform(text, 'Благодать', 32, 'bible');
      const parsed = parseHtml(result);

      expect(parsed.text.startsWith('…')).toBe(true);
      expect(parsed.text.endsWith('…')).toBe(true);
      expect(parsed.text).not.toContain('Начальный фрагмент');
      expect(parsed.text).not.toContain('после середины');
      expect(parsed.highlights).toEqual(['Благодать']);
    });

    it('не добавляет многоточия для короткого текста без обрезки', () => {
      const text = 'Короткий стих про свет';
      const result = pipe.transform(text, 'свет', 100, 'bible');
      const parsed = parseHtml(result);

      expect(parsed.text).toBe(text);
      expect(parsed.text).not.toContain('…');
      expect(parsed.highlights).toEqual(['свет']);
    });

    it('в режиме bible поддерживает е/ё и пунктуацию', () => {
      const text = 'Ибо всё, что написано прежде, написано нам в наставление.';
      const result = pipe.transform(text, 'все что', 100, 'bible');
      const parsed = parseHtml(result);

      expect(parsed.text).toBe(text);
      expect(parsed.highlights).toEqual(['всё', 'что']);
    });

    it('корректно обрезает HTML с несколькими текстовыми узлами', () => {
      const html =
        '<span>Префикс длинный </span><b>искомое слово</b><em> и длинный суффикс в конце</em>';
      const result = pipe.transform(html, 'искомое слово', 24);
      const parsed = parseHtml(result);

      expect(parsed.text.startsWith('…')).toBe(true);
      expect(parsed.text.endsWith('…')).toBe(true);
      expect(parsed.text).not.toContain('Префикс');
      expect(parsed.text).not.toContain('в конце');
      expect(parsed.highlights).toEqual(['искомое', 'слово']);
    });
  });

  describe('сохранение поведения других режимов', () => {
    it('в режиме по умолчанию не включает эквивалентность е/ё', () => {
      const text = 'Ты всё для меня';
      expect(pipe.transform(text, 'все')).toBe(text);
    });

    it('в режиме по умолчанию подсвечивает обычное совпадение', () => {
      const result = pipe.transform('Господь мой свет', 'свет');

      expect(result).toBe(
        'Господь мой <span class="highlighted-text">свет</span>'
      );
    });

    it("в режиме 'full' подсвечивает только целое слово", () => {
      const result = pipe.transform('свет и светлый', 'свет', 150, 'full');

      expect(result).toBe(
        '<span class="highlighted-text">свет</span> и светлый'
      );
    });

    it('возвращает исходное значение при пустом запросе или тексте', () => {
      expect(pipe.transform('Текст', '')).toBe('Текст');
      expect(pipe.transform('', 'запрос', 150, 'song')).toBe('');
    });
  });
});
