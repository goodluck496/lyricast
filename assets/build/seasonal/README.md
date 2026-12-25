# Месячное оформление LyriCast

Графика создана встроенным `image_gen` по согласованной визуальной концепции.
`../icons/lyrilogo.png` заменён согласованным первым вариантом аккуратной доработки: композиция сохранена, контуры и надпись стали чётче.

- `monthly-nature-atlas.png`: 1448×1086, сетка 3×4 без рамок и надписей; январь–декабрь слева направо, сверху вниз. Каждая ячейка имеет пропорции 16:9. Это мягкие фоновые изображения для пробного оформления, не отдельные полноразмерные фотографии.
- `lyrilogo-refined.png`: круглая эмблема с прозрачностью снаружи, извлечённая встроенным `image_gen` из согласованного первого варианта; книга, α/Ω, ноты и проектор сохранены. Та же эмблема используется в `../icons/lyriicon.png` (1024×1024), ICO Electron/установщика и favicon обоих приложений. Все ICO содержат размеры 16, 24, 32, 48, 64, 128 и 256 пикселей.

## Промпты

### Фоновый атлас

Production texture asset: a seamless CONTACT ATLAS of exactly 12 distinct nature photographs in exactly 3 equal columns and 4 equal rows. Total image aspect ratio 4:3, each cell landscape 16:9. Grid fills entire canvas edge to edge. NO gutters NO borders NO rounded corners NO labels NO text NO logos NO symbols. Exact straight cell boundaries at x=1/3,2/3 and y=1/4,1/2,3/4. Each cell standalone beautiful cinematic soft focus European temperate nature wallpaper with calm center negative space. Row1: January snow-covered dark blue conifer forest snowfall; February frozen lake lilac pink dawn ice; March thaw melting snow first green shoots wet forest. Row2: April rain on fresh green leaves; May white blossoming apple orchard drifting petals; June fresh wildflower meadow golden morning sunbeams. Row3: July deep summer dusk meadow sparse fireflies; August golden dry grass meadow sunset seeds; September misty forest first yellow leaves mostly green. Row4: October rich copper orange forest falling maple leaves; November bare branches blue grey fog drizzle; December snow-covered evergreen forest with distant tiny warm bokeh lights. Photorealistic premium atmospheric backgrounds, natural restrained colors and no people/buildings. This is a CSS sprite texture: precise equal grid alignment essential, no surrounding presentation elements.

### Эмблема

Актуальный промпт извлечения эмблемы из согласованного первого варианта (built-in `image_gen`, transparent background):

Precise background-extraction of the supplied approved Lyricast logo. Extract ONLY the existing round dark navy medallion into a square transparent PNG, with 3 percent transparent margin. Preserve the exact approved artwork inside the circle: every note and treble clef in its exact position, cream gold open book alpha omega, projector and triangular gold light, exact colors, highlights, proportions, edges and dimensional finish. Remove ONLY everything outside the circular medallion: rectangular surrounding background, external glow, and the bottom 'Lyricast' wordmark. Do not redesign, simplify, add, or alter internal content. True alpha transparency outside circle. The full circle must be visible uncropped, centered, nearly filling square. This is the production application icon derived from the approved first variant.

Предыдущий промпт эмблемы сохранён ниже для истории.

Reference: `assets/build/icons/lyrilogo.png`. Transparent background enabled.

Edit target is reference Lyricast actual logo. Produce a single clean polished faithful circular emblem isolated on TRUE TRANSPARENT background, square canvas with 6 percent transparent padding. Preserve golden open book with lowercase Greek alpha left page and uppercase omega right page, gold treble clef and musical notes floating above, small dark navy projector below casting gold upward beam, all within dark navy blue circular medallion. Keep composition recognizable and all original main elements; refine contours, balanced line weights, crisp book and notes, restrained gold shading, remove excessive blurred glow. Remove rectangular background, all bottom wordmark text and outside glow entirely. No letters except alpha omega inside book. No seasonal decorations. Professional sharp app emblem usable at 160px diameter. True transparency outside circle.

## Подключение

Существующий browser assets pipeline копирует каталог в `assets/seasonal/`.
Месяц выбирает `MonthlyAppearanceService` при запуске по локальной дате.
`MonthlyBackgroundComponent` показывает одну ячейку атласа, сохраняя её пропорции.
В основном окне opacity 0.30, brightness 0.85, blur 4px. Оба декоративных фона находятся под интерфейсом; подложки списков используют operator-panel CSS-переменные с alpha, а предпросмотры проекции остаются непрозрачными. Заставка использует opacity 1 и яркость 0.65 без размытия.
Заставка и CSS-частицы не подключаются на casting-маршрутах. `prefers-reduced-motion` отключает декоративное движение.

Миниатюра атласа встроена в `monthly-preview.generated.ts` (JPEG 192×144, около 5 КБ).
Она появляется сразу с blur 16px. Общий `MonthlyAppearanceService` загружает основной PNG один раз и ждёт `Image.decode()`; затем оба экземпляра фона переключаются на него за 600ms. При ошибке остаётся миниатюра.
После замены атласа обновить миниатюру: `node tools/prepare-seasonal-preview.mjs`.

Заставка закрывается после загрузки настроек, списков справочников, завершения стартовых HTTP-запросов и отрисовки готовой страницы (для Библии — первой главы/стиха). Фиксированный восьмисекундный fallback убран. Растворение 900ms; ошибка загрузки оставляет сообщение и кнопку повторного запуска.
