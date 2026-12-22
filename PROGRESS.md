# Dev-запуск LyriCast

- `npm run start` запускает шесть watch-задач воркеров через один `nx run-many`. Общая зависимость `common-workers:build` выполняется один раз в этом графе. Это устраняет параллельную запись в `dist/libs/common-workers`, из-за которой запуск на Windows прерывался с `EBUSY`.

# Windows и NDI

- В Windows-пакете x64 модуль `grandi.node` и DLL NDI лежат рядом вне `app.asar`. Скрипт архивации использует каталог `win-unpacked`.
- Скрытое окно NDI открывает маршрут Angular по пути URL. Для второго перевода окно передаёт `role=secondary_bible` и идентификатор канала через query-параметры.
- Основной NDI-канал получает маршрут текущей страницы кастинга через `START_NDI_BROADCAST`. Free Slide использует штатный обмен `OPENED_PAGE` и событиями слайдов. Каналы со специальными ролями сохраняют свои страницы.
- Free Slide передаёт команды YouTube по идентификаторам слайда и плеера. NDI получает стереозвук с частотой 48 кГц из собственного скрытого окна через Electron IPC.
- Интерактивное превью Free Slide читает кадры активного NDI-окна. Chromium направляет клики, перетаскивание и прокрутку в тот же плеер, в том числе когда он находится в отдельном процессе iframe.

# Компоновка Free Slide

- Миниатюры перенесены в нижнюю ленту с горизонтальной сортировкой CDK и прокруткой колесом. Pixi обновляет холст при изменении размеров контейнера, в том числе при сворачивании свойств. Кнопка NDI находится в одном ряду с кнопкой трансляции.

- Сохранение Free Slide сравнивает состояние слайдов после загрузки и выполняется последовательно. Просмотр и переименование используют существующее превью, а изменение содержимого обновляет его.

- Маршрут редактирования скрывает общую шапку. Нижняя лента использует горизонтальный ngx-scrollbar с прокруткой колесом и сортировкой CDK. Сайдбар показывает историю, а демонстрационные кадры переходов используют движок Pixi трансляции.

- Редактор управляет видимостью общей шапки на время своего жизненного цикла. Создание и действия со слайдами находятся в ленте. При удалении индексы пересчитываются, последний слайд остаётся доступен для сброса.

- Превью переходов встроено в карточки. Один холст Pixi перемещается в активную карточку, а параметры из формы можно проиграть на кнопке предпросмотра.

- Удаление передаёт ID удаляемого слайда воркеру и сохраняет новый порядок одной транзакцией. Редактор отправляет записи последовательно, чтобы предыдущее автосохранение не вернуло удалённый слайд.

- Во время активного кастинга боковое превью Free Slide показывает кадры основного NDI-канала через существующий Electron bridge. Если кадр недоступен, используется обычное превью слайда.

## 2026-12-13 — Качество Full NDI

- Ручной запуск и автозапуск используют ndiStreamConfig из common-electron. В настройках канала сохраняются разрешение, FPS и флаг адаптации.
- Окно Electron рендерит 1920 × 1080 для всех профилей. NdiVideoOutput масштабирует кадр и регулирует повторы перед передачей в SDK. Превью и ввод остаются в координатах исходного окна.
- Кодирование Full NDI остаётся в NdiBroadcasterService. Другой кодировщик можно подключить через функцию записи кадра. HX не реализован.


## LC-52 — единая раскладка стихов
- BibleVerseContextComponent используется в операторском превью и casting, включая второй перевод.
- Размер шрифта рассчитывается только по data-fit-current; соседние стихи наследуют его и обрезаются в свободных строках сетки.
- Navigate payload дополнен contextContent (до трех стихов), secondaryContent включает соседей. Имена bridge events сохранены.

- LC-52: переключатель bibleVerseContextEnabled сохраняется в оформлении и передается существующим bridge; ResizeObserver определяет многоточия при обрезке, CSS mask добавляет затухание к внешним краям.

- LC-52: предыдущий контекст обрезается горизонтально без переноса; симметричные отступы deck центрируют текущий стих; соседние блоки скрываются, если не хватает высоты целой строки. Дефолт maxFontSize — 110.

- LC-52: полоса оказалась Reveal progress (глобальная высота15px), отключен в preview. Явный split больше не подавляется наличием dedicated канала; последние данные перевода повторно применяются после обновления настроек. opacityPercent передается существующим secondary settings bridge, ползунок MatSlider в табе второго перевода.

## LC-62 — Песни2 / Pixi pilot
- Новая songs2-feature library монтируется под songs-feature/pixi. Переиспользуются SongPageComponent, store/effects и остановка при выходе. Menu: Песни2.
- SONG_RENDERER_CONFIG задает путь casting и выбирает Pixi-preview; default HTML прежний. Song bridge action names и родительский сегмент songs-feature сохранены.
- SlideTransitionService вынесен в common-browser, старый free-slide файл — совместимый re-export.
- PixiSongRenderer — легкий плеер Text, без editor providers/history/selection. Один компонент в обоих окнах; virtual1920x1080, fit, font load, очередь latest frame, idle ticker stop, ResizeObserver и cleanup.
- Переходы настраиваются существующими пресетами и duration, передаются внутри appearance через существующий bridge.
- Пилот: HTML текста упрощается до plain text с сохранением переносов; фон — существующая CSS-поверхность. Метрика в preview отражает подготовку текста, не полный GPU frame time.

- Route effects пилота имеют отдельную NgRx source identity и фильтр активного renderer, чтобы сохраненные effects HTML/Pixi не конкурировали. Pixi casting вынесен во вторичную lazy entrypoint song-feature/pixi; preview подключается @defer.

- Bridge decorator поддерживает вычисление URL-сегмента через DI (прежние строки совместимы). Song casting receiver фильтрует полный HTML/Pixi casting path, чтобы сохраненные receiver subscriptions не дублировали события при смене движка.

- LC-62: PageContainer получает songPagePath из SONG_RENDERER_CONFIG вместо hardcoded HTML path; RouterTestingHarness подтвердил регистрацию header/sidebar для обоих маршрутов.

- LC-62: общий presenterCommand маппит PageUp/PageDown, Enter, Tab и KeyB (включая русскую раскладку); синхронный preventDefault и защита полей/контролов/repeat. isActivePage использует реальный pagePath. SongBlackoutService синхронизирует sidebar/bridge; Pixi blackout перекрывает фон, Enter возобновляет последний блок.

- LC-62: общий SlideTransitionPreviewComponent вынесен в ui-lib secondary entrypoint; free-slide import совместим через re-export. PixiSongControls через @defer использует шаблоны PrimeNG Select с одной переиспользуемой Canvas-анимацией пунктов, без подключения free-slide store.

- LC-62: группы парных эффектов и checkbox Инвертировать; старые reverse presets распознаются без миграции. Renderer использует индекс реально показанного блока и ключ песни для направления, одинаково в preview/casting; при новой песне счетчик направления сбрасывается логически.

- LC-62: casting-flow разбивает вложенный featureName на сегменты для первого NDI loadURL и unfreeze. Иначе encodeURIComponent превращал slash в %2F. Регрессионный flow-тест подтверждает первый open/ready/start без второго клика.

- LC-62: явный tourAnchorId в типе MenuItem разделяет menu:songs и menu:songs-pixi. Глобальный поиск использует optional Bible selectors без createFeatureSelector; lazy Bible-store не требуется до входа в раздел, после регистрации данные доступны автоматически.

- LC-62: global search распознает оба маршрута песен (клик/Ctrl+F), select/play результата сохраняют Pixi; helper song-search-route общий. PixiSongControls перемещен в projection slot casting-appearance-extra во вкладке Оформление между шрифтом и тенью, заголовок Переходы.

- LC-62: автоматический выбор песни больше не запускает/не возобновляет onboarding: совместимый goToOrRestart делегирует tryNext только для активного тура. Ручные start/startFrom сохранены.

- LC-62: снег в casting увеличен вдвое: Pixi1->2, старые songs/free-slide1.3->2.6; operator UI и отключенный Bible casting сохранены.


### Songs2: slide metadata and transitions
- Song number and split-block progress share the Pixi renderer in preview and casting.
- Persistent overlay is separate from the transitioning text container; progress uses a bounded animation and stops on renderer disposal.
- Shared zoom/rotate/wipe transitions fade both transparent scenes; flip hides the collapsed outgoing scene.

- Songs2 section headings now live in the fixed overlay; appearance.songSectionFontSize defaults to 64px and reuses the existing appearance bridge and per-song persistence. Transitions receive only the lyrics text scene.
- The song number uses the same font size as the section heading. Pixi casting readiness waits for both renderer initialization and route navigation completion before emitting openedPage, so the route-filtered bridge can accept the first start event.
- First startup also waits for SettingsService.init before choosing NDI/display channels. Concurrent initialization calls share one promise; an early click continues after settings load instead of selecting the display fallback from an empty channel list.
- Live Electron tracing located the remaining failure in native NDI sender creation: replacing an existing stream could fail with "Failed to create NDI sender". NdiBroadcasterService now reuses unchanged streams, coalesces concurrent starts, and awaits sender release before replacing a stream with changed settings. The existing OPEN_PAGE bridge owns route changes.
