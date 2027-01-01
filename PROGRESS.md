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
- Application Settings > General now selects the available song version. UserSettingsService persists newSongsEnabled (old version by default); the menu shows one version and operator-page guards redirect hidden versions. Casting routes remain independent. Global search uses the selected version outside song pages.
- LC-52 release preview: LyriFitTextDirective now accepts reservedLines. Bible preview reserves two same-font lines when neighbor context is enabled for a single verse; fitting previously measured only the current verse, leaving too little height for neighbors at saved 140px settings. All preview branches use the same reservation and toggle changes trigger refitting.
- Bible chapter-boundary arrows reuse requestAutoStartCasting before changePath and wait for the target verse. changePath$ continues directly after selecting its book instead of subscribing too late to its own selectBook action. Keyboard navigation ignores incomplete/loading selections.

### Месячное оформление запуска
- Angular shell использует общий MonthlyAppearanceService: 12 природных фонов по локальному месяцу запуска, единый выбор для заставки и рабочего окна.
- MonthlyBackgroundComponent — декоративный блок оболочки (готового аналога в ui-lib/PrimeNG нет); CSS-переменные задают видимость, затемнение и размытие. Атлас 3x4 содержит только фоны, без подписей и логотипа.
- SplashScreenComponent переиспользован: отдельная улучшенная эмблема на прозрачном фоне (до 184px), CSS-частицы по месяцу, prefers-reduced-motion. Готовность приложения не задерживается ради анимации.
- Основное окно сохраняет статический фон 15%, brightness 0.55, blur 4px под контентом. Existing ambient background и его настройки сохранены; casting-маршруты не подключают месячный фон.
- Оригинальный assets/build/icons/lyrilogo.png сохранён. Новые PNG находятся в assets/build/seasonal и копируются существующим browser assets pipeline.
- Проверка месячного оформления: tsc --noEmit и ngc --noEmit для apps/browser прошли; ngc сообщает только два существующих unused-import предупреждения. SCSS компилируется; проверены 12 различных ячеек, граница года и fallback даты. Изолированный CSS preview в Edge: логотип 184/128px, muted opacity 0.15 + brightness 0.55 + blur 4px. Electron не собирался и не запускался; реальное сочетание с непрозрачными панелями требует просмотра после сборки.
- Выход заставки: Angular animate.leave, 240ms, без блокировки кликов; reduced-motion сокращает исчезновение до 1ms. На casting-маршрутах заставка исключена.

### Уточнение месячного оформления и готовности интерфейса
- StartupReadinessService в browser shell объединяет готовность настроек/шрифтов, списков справочников, страницы и активных HTTP-запросов. startupLoadingInterceptor включён перед auth interceptor, чтобы дождаться полной цепочки обработки. Заставка снимается после afterNextRender и двух browser frames; преждевременный выход по первой навигации и fallback 8s удалены. Ошибка остаётся на заставке с повторным запуском.
- Страница Библии отмечает готовность после первой главы/стиха; пустые переводы/книги не блокируют пустой интерфейс. Оригинальные несвязанные правки навигации сохранены.
- animate.leave растворяет заставку 900ms. Только MAIN window получает заставку и явную загрузку списков справочников; casting исключён по preload window type и маршруту.
- Итоговая видимость фона 30%, brightness 0.85, blur 4px. Overlay/screen подход отменён: месячный и ambient слои снова ПОД интерфейсом. Только подложки списков получают alpha через operator-panel CSS variables. Превью проекции непрозрачно и не меняет цвета; общие theme selectors списка вынесены через @at-root (раньше компилировались в недостижимый .list-search html...).
- Мгновенный встроенный JPEG preview атласа 192x144, 4949 bytes, blur 16px. Основной PNG декодируется один раз сервисом и заменяет preview за 600ms; при сбое остаётся миниатюра. Генератор: tools/prepare-seasonal-preview.mjs.
- Проверки: ngc --noEmit (включая TS и шаблоны), SCSS, 8 focused Jest tests. В изолированном Edge preview при включении wallpaper пиксель непрозрачного casting-preview сохранил RGB [50,37,59], фон виден через список. Полный Electron запуск/сборка не выполнялись.

### Исправление первого входа в Библию после старта на песнях
- В живом dev renderer подтверждён рассинхрон: dropdown формы содержит перевод, но Bible state.selectedTranslate отсутствует и books=[] после reload на Песни2 и перехода в Библию.
- Начальная установка перевода теперь patchValue(..., emitEvent:false) + явный selectTranslate после регистрации lazy providers. Временный disableFormEmitChange для синхронизации пути больше не может проглотить этот выбор; обычное ручное изменение перевода сохраняет прежний поток.
- StartupReadinessService ждёт данные и для songs-feature. SongPage сообщает готовность после загрузки первой песни и восстановления её настроек (либо после получения пустого списка); навигация сама не завершает заставку.
- Проверено в уже запущенном Electron dev через inspector: reload /main/songs-feature/pixi/songs -> 3 справочника, 3300 песен, первая песня; переход /main/bible-feature/bible -> 66 книг, книга 1, стих 1, 66 элементов списка. Сборка вручную не запускалась.

### Клавиши презентера для Библии
- Причина: operator BiblePage обрабатывал только ArrowUp/ArrowDown, Enter/Escape с debounce(100); PageUp/PageDown отсутствовали и в casting handler. Отмена нативной прокрутки в отложенном обработчике не работала своевременно.
- presenterCommand вынесен из song-feature в common-browser/helpers. Старая song entrypoint сохранена через re-export; единственный общий parser используется обоими разделами.
- BiblePage синхронно разбирает команды после проверки loading/verse/active-route; PageUp/PageDown, стрелки и Tab навигируют, Enter/Escape сохраняют start/pause. Текстовые поля, modifiers, repeat и уже обработанные события исключаются. Удалён прежний type assertion tuple из заменённого обработчика.
- Окно Bible casting распознаёт PageUp/PageDown и общие navigation keys через тот же parser, сохраняя navigateLocalVerse и существующий transport.
- Проверено: tsc --noEmit, 15 Bible tests (presenter + границы глав), 8 прежних song presenter tests. В живом Electron dev синтетические PageDown/PageUp переключили стих 1 -> 2 -> 1, оба события синхронно defaultPrevented=true. Трансляция была на паузе и ради проверки не запускалась; физический пульт не проверялся.

### Безрамочное главное окно в production
- Production MAIN BrowserWindow создаётся с frame:false; dev сохраняет нативную рамку и меню. configureMainWindowChrome вызывается на ready-to-show, чтобы maximize не показывал пустое окно до готовности renderer. После сворачивания/выхода из максимизации окно снова разворачивается в рабочую область экрана; перемещение, ручное изменение размера и fullscreen отключены.
- Типизированный preload Context получил optional getMainWindowChrome/minimizeMainWindow/closeMainWindow. IPC проверяет, что sender — webContents живого MAIN окна. Закрытие вызывает BrowserWindow.close(), сохраняя существующий main close -> closeAllCastingWindows flow.
- WindowChromeService в browser shell feature-detects preload и включает две PrimeNG-кнопки справа сверху только после подтверждения main process. Новый reusable UI component не создавался. Кнопки доступны над заставкой; sidebar/header резервируют место, отдельной полосы заголовка нет. Casting и plain browser без кнопок.
- Проверки: tsc Electron, ngc browser --noEmit (только два прежних unused-import предупреждения), SCSS и 10 focused tests (6 native/IPC, 4 browser bridge) прошли. Production build и перезапуск Electron не выполнялись; нативное поведение развёрнутого окна на Windows требует проверки после сборки.

## Исправления после релиза: оболочка, снег и медиа слайдов

- Видимость общей панели определяется завершённой навигацией в MainComponentService, а не временем жизни кешируемого редактора. Поиск скрыт в редакторе презентации, настройках и викторине.
- Оба варианта кастинга песен учитывают наличие активного процесса и паузу для SnowfallManager.
- OverlayService хранит iframe по ID узла и синхронизирует геометрию через ticker редактора; слой не зависит от выделения и направляющих.
- LocalMediaService использует AssetStorageService, CommandBusService и HistoryService для добавления видео и аудио. Аудиодорожка принадлежит ShapeNode (audioUrl/audioAssetId), фон настраивается существующими инструментами фигуры. Новый тип узла не вводился.
- NativeMediaCastingService владеет HTML video/audio, обрабатывает FREE_SLIDE_MEDIA_CONTROL через существующий BridgeService и очищает ресурсы при смене слайда/уничтожении. YouTube сохраняет прежнее событие.
- Выбранный локальный файл сохраняется как ассет. Прямые пути преобразуются в file URL; доступность пути зависит от компьютера и режима Electron. Для переносимых презентаций используется выбор файла.
- VideoNode создаёт отдельный VideoSource без автоматического воспроизведения в редакторе и освобождает его при уничтожении.
- Нужна ручная проверка в собранном Electron: маршруты с кешем, снег после stop, YouTube с отключёнными направляющими, локальные видео/аудио и перемотка. Сборку выполняет пользователь.
- Undo/redo теперь уведомляют подписчиков автосохранения; аудио-ассеты учитываются сканером используемых материалов. Превью берёт свежую версию слайда из slides$, а загрузка миниатюр уведомляет редактор о визуальном изменении.
- Проверено: tsc browser --noEmit, ngc browser --noEmit (два прежних предупреждения о неиспользуемых импортах), 30 focused tests: маршруты панели, SnowfallManager, нормализация путей, управление/очистка native media, аудио блока и undo/redo. Production build не запускался.
- Доработка модалок медиа: явная адаптивная SCSS-раскладка вместо отсутствующих utility-классов; PrimeNG InputText, раздельные секции ссылки/файла, оформленная кнопка выбора файла и footer с отменой. Бизнес-логика добавления медиа сохранена.

### Стрелки перелистывания после перехода из презентации
- Кешируемый FreeSlideComponent больше не отменяет события клавиатуры на чужих маршрутах. Обработчик проверяет активность маршрута и использует общий presenterCommand: влево/вверх назад, вправо/вниз вперёд, PageUp/PageDown сохранены.
- Убрана задержка debounce у клавиатуры: направление обрабатывается и native scrolling отменяется синхронно. Guard редактируемых полей, модификаторов и уже обработанных событий переиспользуется из общего helper.
- Перелистывание: tsc browser и 34 focused tests прошли (FreeSlide, общий presenter helper песен, Библия). Регрессия проверена событием, проходящим сначала через неактивный кешируемый редактор.

### Звук NDI
- Найден и воспроизведён дефект жизненного цикла: после полной загрузки нового документа offscreen-окно продолжало отправлять видео, но аудиозахват оставался уничтоженным. До правки после reload приходило 0 аудиопакетов.
- NdiBroadcasterService запускает захват на did-finish-load и повторяет попытку при media-started-playing. Preload объединяет параллельные старты, переиспользует живой AudioContext, очищает граф/track на pagehide и после ошибок, восстанавливается после ended. Моно вход дублируется в два planar-канала. IPC NDI_AUDIO_FRAME и формат FLTp сохранены.
- Проверки: tsc Electron --noEmit и 8 focused tests прошли. Изолированная проверка реальными Electron 34.5.8 и NDI SDK 6.3.2 с HTMLAudioElement и немузикальным тестовым сигналом подтвердила одновременный приём видео 1920x1080 и ненулевого stereo PCM 48000 Hz / 1024 samples; после reload пришло 11 новых пакетов. Приложение не собиралось и не перезапускалось.
- Пользователь принимает NDI Toolkit PRO на телефоне: отсутствие звука сразу после полного старта именно в этой связке пока не воспроизведено. Проверка на локальном NDI-приёмнике успешна; mute/громкость монитора телефона требуют проверки на устройстве.

### Повторный старт презентации и ранняя команда воспроизведения аудио
- FreeSlideReducers сбрасывает freeSlideNavigateState на open/start/stop. Новый selectFreeSlideCastingFrame формирует слайд и переход из одного снимка state; кастинг и resize используют его, без смешивания разных RxJS-эмиссий процесса и навигации.
- Выбранный слайд записывается в стор до ожидания автосохранения предыдущего: быстрый Start читает актуальное намерение пользователя. Предыдущий кадр не раскрывается при повторном старте до готовности запрошенного слайда.
- NativeMediaCastingService.prepare начинает загрузку слайда до асинхронного рендера. Команды медиа ожидают появления плеера/asset URL; pause/stop очищают очередь, устаревший рендер отменяется при новом запросе. Имена MEDIA_CONTROL_EVENT и bridge transport сохранены.
- Проверено 19 focused tests (сессии 5 → stop → 2 → start, старт без stop, быстрая смена выбора при сохранении, задержка audio asset, отмена ожидающего Play) и tsc browser --noEmit. В изолированном Electron + NDI SDK тесте NativeMediaCastingService при искусственной задержке asset URL 600 мс отдал ненулевой stereo 48 kHz через реальный NDI-приёмник одновременно с видео 1920x1080. Сборка приложения не выполнялась.

### Проверка аудиоссылок и ошибки воспроизведения
- Пользователь подтвердил: скачанный файл воспроизводится. HEAD-проверка ссылки zvukipro.com/index.php?do=download&id=89940 показала редирект на text/html для запроса извне; скачивание MP3 сайт разрешает со своей страницы. Удалённый аудиоконтент в диагностике не скачивался.
- LocalMediaService проверяет метаданные HTTPS-аудио браузерным декодером до добавления блока. Неподходящая ссылка оставляет модалку с понятной ошибкой. Ограничение ожидания метаданных 15 секунд не позволяет навсегда заблокировать busy-состояние.
- NativeMediaCastingService сообщает об ошибках ранее сохранённых блоков через FREE_SLIDE_MEDIA_ERROR → BridgeService → sidebar рядом с управлением. Загрузка скачанных файлов не менялась.
- Проверки: ngc browser --noEmit (два прежних предупреждения), 8 focused tests, изолированный Electron-тест: прямой локальный WAV принят, endpoint с редиректом на HTML отклонён. Сборка приложения не запускалась.

### Пиктограммы типов блоков в редакторе
- EditorNodeBadgesService — отдельный editor-only DOM service в PIXI_EDITOR_PROVIDERS. Использует существующие PrimeIcons: текст, изображение, видео, веб/YouTube, фигура, рисунок, группа; аудиофигура получает значок динамика.
- Значки закреплены у верхнего левого угла, следуют за геометрией, сохраняют читаемый размер при zoom и не перехватывают мышь. Скрытые/удалённые узлы и вложенные дочерние узлы группы не оставляют значков.
- Значки находятся в DOM-host редактора, а не в Pixi world: serialize/snapshot/PPTX/preview их не включают. Casting не создаёт этот сервис. Очистка привязана к clearAllNodes и ngOnDestroy.
- Проверки: tsc browser --noEmit, 11 focused tests и git diff --check прошли. Запуск отдельного Electron-окна для визуального снимка отклонён автоматической проверкой с причиной blocked by policy; визуальная проверка в приложении не выполнена.

### Контекстное меню у границ редактора
- ContextMenuService измеряет готовое меню до показа, открывает его выше/левее при нехватке места и ограничивает координаты видимым пересечением canvas host, окна и обрезающих родительских панелей.
- Для маленькой рабочей области ограничены maxWidth/maxHeight; длинное меню прокручивается внутри. При закрытии/повторном открытии удаляются подписки старого меню, при resize меню закрывается. Новые компоненты и зависимости не добавлялись.
- Проверки: tsc browser --noEmit и 5 focused tests прошли (нижний/правый край, обычная позиция, clipping родителя, маленький host, повторное открытие и закрытие). Сборка не выполнялась.

### Масштаб сцены при сворачивании панели редактора

- SceneViewportService отделяет постоянные координаты слайда от масштаба просмотра. ResizeObserver изменяет размер renderer и fit transform, сохраняя размеры/позиции блоков и размеры сцены для сериализации.
- Масштаб пользователя применяется поверх fit scale; рамка сохраняет экранную толщину. Пересчёт учитывает изменение высоты панели действий при переносе кнопок.
- Добавлены регрессионные проверки открытия/закрытия панели для 16:9, 4:3, свободного формата и zoom. Сборка не запускается по правилам проекта.


## LC-63 — Реактивная локаль и сохранение языка
- Базовый механизм локализации размещён в `libs/common-browser/src/lib/i18n/`: типы и валидация `AppLanguage` (`ru`, `en`, `ky`, `kk`) в `i18n.types.ts`, словари в `locales/{ru,en,ky,kk}.ts`, локализации PrimeNG в `primeng-locales.ts`.
- Порядок добавления ключей: ключ добавляется в `RU_TRANSLATIONS` (задаёт структуру и тип `TranslationKey`), после чего TypeScript требует аналогичного ключа в `en.ts`, `ky.ts` и `kk.ts`. Поддерживаются именованные параметры (`{param}`) и формы множественного числа (`PluralForms`).
- `I18nService` (`libs/common-browser/src/lib/services/i18n.service.ts`) — единый реактивный источник локали на Angular Signals (`language`, `dictionary`, `isReady`, `whenReady()`). Обновляет `document.documentElement.lang`, `PrimeNG.setTranslation()` и синхронизируется между окнами через событие `storage` без обратной записи.
- Standalone `TranslatePipe` (`| translate`) в `libs/common-browser/src/lib/pipes/translate.pipe.ts` реагирует на смену языка для неизменного ключа, включая `OnPush`-компоненты.
- Восстановление локали разделено на загрузку (`UserSettingsService.loadAndApplyAppearance()` с приоритетом Electron → `localStorage['lyricast.lang']` → `ru` и `I18nService.applyLoadedLanguage()`) и пользовательский выбор (`I18nService.setLanguage()` → `UserSettingsService.saveLanguage()`). Запоздавший ответ загрузки не перезаписывает явный выбор пользователя.


# Исправление назначения каналов кастинга

- Общий `createCastingFlow` открывает все включённые каналы через `SettingsService.openActiveCastingWindows`.
- Физические окна получают начальный маршрут и роль через `OpenWindowArgs.initialPage`. Повторное открытие адресует переход конкретному окну. Это убирает зависимость от общего APP_INIT и широковещательного OPEN_PAGE.
- При каждом запуске обновляется список дисплеев; недоступные назначения сохраняются без перенаправления на чужой экран. Окна не центрируются поверх заданных координат.
- Маршрут суфлёра подключает состояния и принимающие эффекты песни и Библии. Декоратор bridge поддерживает несколько допустимых маршрутов.
- Определение типа и канала окна в IPC использует отправителя webContents, чтобы не зависеть от смены процесса при загрузке страницы.
- Проверки: tsc browser/electron --noEmit, 8 тестов (назначения каналов, hot-plug, физический выход + NDI, смена страницы NDI, приём данных суфлёром, первый запуск Pixi), git diff --check прошли.
- Сборка не запускается. Физические HDMI/LAN-мониторы и внешний NDI-приёмник требуют проверки на оборудовании.

## Повторный запуск после Стоп и новый суфлёр

- После открытия каналов `createCastingFlow.onOpenPage$` повторно отправляет текущий процесс кастинга, не дожидаясь новой навигации в уже открытом окне. Ошибка открытия одного запроса не завершает поток повторных запусков.
- `openCasting` песни очищает навигацию предыдущего запуска.
- `stage-content.ts` сопоставляет глобальный индекс с куплетом, берёт полный исходный куплет независимо от разбиения на основном экране и восстанавливает переносы из HTML через общий `htmlToPlainText` (его также использует Pixi).
- Суфлёр показывает текущий куплет целиком; `stage-layout.ts` подбирает размер по фактическому DOM, затем выделяет остаток высоты под 0–2 визуальные строки следующего куплета за разделителем. Подъём следующего куплета реализован через Web Animations API (280 мс) отдельно от общих эффектов слайдов.
- Проверены модель контента, приём bridge в реальном Angular fixture, локализация и Pixi. Проверка раскладки в headless Chromium использует фактический SCSS и `stage-layout.ts`: 1920×1080, 1280×720, 800×600, 360×640, короткий/длинный текст и параметры анимации. Это отдельный макет, не живой Electron.
- Проверка Angular с `--noEmit` прошла с двумя прежними предупреждениями. Сборка приложения не запускалась; повторные циклы на физических дисплеях и NDI остаются аппаратной проверкой.

## Общий рендерер суфлёра, второй перевод и автозапуск NDI

- `StageScreenComponent` в `ui-lib` используется и маршрутом суфлёра, и вкладкой «Сцена» в sidebar песни. Специализированного общего рендерера раньше не было. Компонент содержит только отображение, измерение и анимацию; bridge/state остаются в маршруте. Модель полного куплета перенесена в общий browser helper.
- Оба размера используют один холст 1920×1080 с пропорциональным масштабом. Шрифт следующего блока равен 90% текущего без ограничения 36 px; остаются максимум две визуальные строки, если они помещаются.
- Переход заменён: видимые строки следующего блока остаются в своей исходной позиции, затем поднимаются, увеличиваются и раскрывают полный текст (500 мс). Отдельный слой старого куплета затухает (420 мс). Общие эффекты слайдов не используются; отменённые переходы не завершают более новые.
- Общий `outputChannelPage` выбирает одинаковые маршруты для физических окон и NDI. При кастинге Библии канал сцены переходит на стандартную Bible casting страницу с `role=secondary_bible`; при возврате к песне возвращается на суфлёр. NDI обновляет маршрут при повторном использовании отправителя; query-параметры заменяются, чтобы роль не терялась и не сохранялась ошибочно.
- Второй перевод больше не подменяется основным при отсутствии текста. Навигация обновляет состояние до готовности Reveal. Суфлёр отправляет готовность после NavigationEnd, чтобы bridge не потерял данные при переключении маршрута.
- Автозапуск читает актуальное `outputChannels` с поддержкой старого `channels`. Он не перезапускает уже открытые оператором каналы. Запрос ручного запуска, совпавший с созданием NDI-отправителя, применяется после завершения автозапуска, а не теряется.
- Проверки: 27 focused tests (9 NDI lifecycle, 6 channel/navigation, 2 Bible secondary, 7 browser stage/localization, 3 shared renderer); Angular/Electron проверки без emit. Браузерный стенд с фактическими шаблоном/стилями/логикой общего компонента подтвердил равенство шрифтов/переносов выхода и превью, начальную геометрию перехода, раскрытие и затухание. Electron и NDI lifecycle тесты используют моки; аппаратный NDI-приёмник и запуск собранного приложения не проверены. Сборка не выполнялась.

### Максимальный размер текста суфлёра

- Убран потолок `min(96px, 4.6% ширины)` из `fitStageContent`. Верхняя граница поиска определяется доступной высотой, окончательный размер — фактическим размещением текста по ширине и высоте.
- Полный текущий куплет и до двух визуальных строк следующего подбираются совместно. Следующий текст масштабируется до 90% текущего; если следующего нет, вся область используется текущим.
- Проверены 3 теста общего рендерера, browser tsc без emit и браузерный стенд с переходом/равенством превью и выхода. На том же проверочном тексте размер вырос с 84.8 до 110.4 px, следующего — до 99.4 px. Сборка приложения не запускалась.

### Разделённые куплеты и пустое состояние

- По уточнению пользователя суфлёр показывает текущую часть слайда, а не полный исходный куплет/припев. Общая модель `stageSongFrame` использует плоскую последовательность casting parts и `globalSongIndex`; под разделителем находится следующая часть, включая части внутри одного куплета. Счётчик, начальный выбранный слайд, навигация и превью используют ту же последовательность.
- Убрана надпись «Ожидание контента» из общего компонента суфлёра: без контента текстовая область пуста и в выходе, и в превью.
- Проверки охватывают разбиение куплета/припева, начальный выбранный слайд, соседние части, границы последовательности, устаревшую навигацию и bridge-приём разделённого куплета. Сборка приложения не запускается.
