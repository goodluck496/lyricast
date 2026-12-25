import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HighlighterPipe, PageContainerComponent } from '@lyri-cast/ui-lib';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { InputTextModule } from 'primeng/inputtext';

import {
  BibleBookShort,
  BibleBookType,
  BibleChapterSection,
  BibleChapterShort,
  BibleTranslateShort,
  BibleVerse
} from '@lyri-cast/entities';
import {
  combineLatest,
  debounceTime,
  delay,
  filter,
  fromEvent,
  map,
  Observable,
  of,
  take,
  tap,
  withLatestFrom
} from 'rxjs';
import { skip } from 'rxjs/operators';
import { filterEmpty } from '@lyri-cast/common';
import { Store } from '@ngrx/store';
import { selectSelectedHistoryKey } from '@lyri-cast/navigator-feature';

import {
  BibleActions,
  BibleState,
  BibleTranslationSelectionService,
  createBibleSecondaryTranslationCacheKey,
  resolveBibleTranslation,
  selectBooks,
  selectChapterLoading,
  selectSecondaryTranslationCache,
  selectSecondaryTranslationSettings,
  selectSelectedBibleVerse,
  selectSelectedBook,
  selectSelectedChapter,
  selectSelectedChapterSections,
  selectSelectedPath,
  selectSelectedTranslate
} from '@lyri-cast/bible-store';
import { BibleChapterComponent } from '../../components/bible-chapter/bible-chapter.component';
import {
  DashBoxComponent,
  DashBoxTemplates,
  IUiLyriDashItem,
  IUiLyriItemInList,
  IUiLyriListItem,
  ListBoxComponent,
  ListBoxTemplates
} from '@lyri-cast/form';
import {
  CastingAppearanceService,
  LoadingStatusService,
  OnboardingHelpService,
  PAGE_CONTAINER_TEMPLATES,
  Pages,
  SidebarService,
  TranslatePipe,
  getLanguageFlagUrl,
  presenterCommand,
} from '@lyri-cast/common-browser';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BibleApiService } from '@lyri-cast/data-access-bible';
import { Router } from '@angular/router';
import { Actions, ofType } from '@ngrx/effects';
import { BibleSidebarComponent } from '../../components/bible-sidebar/bible-sidebar.component';
import { BibleSidebarData } from '../../types';
import { ToggleButtonModule } from 'primeng/togglebutton';
import { SvgIconComponent } from '@lyri-cast/svg-icons';
import { ButtonDirective } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { PopoverModule } from 'primeng/popover';
import { TourPrimeNgModule } from 'ngx-ui-tour-primeng';
import { BibleOnboardingService } from '../../services/bible-onboarding.service';

@Component({
  selector: 'lyri-bible-page',
  standalone: true,
  imports: [
    CommonModule,
    PageContainerComponent,
    FormsModule,
    InputTextModule,
    SelectModule,
    ReactiveFormsModule,
    ListBoxComponent,
    HighlighterPipe,
    BibleChapterComponent,
    PopoverModule,
    BibleSidebarComponent,
    DashBoxComponent,
    ToggleButtonModule,
    SvgIconComponent,
    ButtonDirective,
    TourPrimeNgModule,
    TranslatePipe,
  ],
  templateUrl: './bible-page.component.html',
  styleUrl: './bible-page.component.scss',
})
export class BiblePageComponent implements OnInit, AfterViewInit {
  bibleFormGroup = new FormGroup({
    translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
      null
    ),
    book: new FormControl<IUiLyriListItem<BibleBookShort> | null>(null),
    chapter: new FormControl<IUiLyriListItem<BibleChapterShort> | null>(null),
    content: new FormControl(null),
  });
  lyriBibleChapter = viewChild(BibleChapterComponent);
  disableFormEmitChange = false;
  bibleTranslates: IUiLyriListItem<BibleTranslateShort>[] = [];
  booksLikeList = false;
  isLoading = signal(true);
  firstLoad = false;
  protected readonly ListBoxTemplates = ListBoxTemplates;
  protected readonly BibleBookType = BibleBookType;
  protected readonly Pages = Pages;
  protected readonly PAGE_CONTAINER_TEMPLATES = PAGE_CONTAINER_TEMPLATES;
  protected readonly DashBoxTemplates = DashBoxTemplates;
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  private readonly elRef = inject(ElementRef);
  private readonly apiSrv = inject(BibleApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly store = inject<Store<BibleState>>(Store<BibleState>);
  bookList$: Observable<IUiLyriDashItem<BibleBookShort>[]> = this.store
    .select(selectBooks)
    .pipe(
      filterEmpty(),
      map((data) => {
        return data.map((el) => {
          return {
            title: el.title.full,
            searchKey: String(el.number),
            baseEntity: el,
          } satisfies IUiLyriItemInList<BibleBookShort>;
        });
      }),
      tap(() => {
        this.bibleFormGroup.patchValue({ book: null, chapter: null });
      })
    );

  chapterList$: Observable<IUiLyriItemInList<BibleChapterShort>[]> = this.store
    .select(selectSelectedBook)
    .pipe(
      map((data) => {
        if (!data) {
          return [];
        }
        return data.chapters.map(
          (el: BibleChapterShort, index) =>
            ({
              title: el.title,
              searchKey: String(el.number),
              baseEntity: el,
              index,
            } satisfies IUiLyriItemInList<BibleChapterShort>)
        );
      })
    );

  sectionList$: Observable<BibleChapterSection[]> = this.store.select(
    selectSelectedChapterSections
  );
  private readonly actions$ = inject(Actions);
  private readonly sidebarService =
    inject<SidebarService<BibleSidebarData>>(SidebarService);
  private readonly loadingStatusService = inject(LoadingStatusService);
  bibleTranslates$: Observable<IUiLyriListItem<BibleTranslateShort>[]> =
    this.apiSrv.getTranslates().pipe(
      map((data) =>
        data.map(
          (el) =>
            ({
              title: el.title || el.sourceTitle,
              searchKey: el.keyForSearch,
              baseEntity: el,
            } satisfies IUiLyriListItem<BibleTranslateShort>)
        )
      ),
      tap(() => {
        this.isLoading.set(false);
      })
    );
  setBooks$ = this.actions$
    .pipe(
      ofType(BibleActions.setBooks),
      delay(0),
      map((payload, index) => {
        const firstBook = payload.data[0];
        if (!firstBook) this.loadingStatusService.finishInitialLoading();
        if (firstBook && !this.firstLoad) {
          this.firstLoad = true;
          this.bibleFormGroup.controls.book.setValue({
            searchKey: firstBook.number.toString(),
            title: firstBook.title.full,
            baseEntity: firstBook,
            index,
          });
        }
      })
    )
    .subscribe();
  private readonly onboardingHelpService = inject(OnboardingHelpService);
  private readonly bibleOnboarding = inject(BibleOnboardingService);
  private readonly appearanceService = inject(CastingAppearanceService);
  private readonly bibleTranslationSelection = inject(
    BibleTranslationSelectionService
  );
  private pendingAutoStartPath: string[] | null = null;

  getTranslateFlag(translate: BibleTranslateShort | null | undefined): string | undefined {
    return getLanguageFlagUrl(translate?.lang);
  }

  constructor() {
    this.bibleFormGroup.controls.translate.valueChanges
      .pipe(
        filterEmpty(),
        filter(() => !this.disableFormEmitChange)
      )
      .subscribe((value) => {
        const translate = (value && value.baseEntity) || null;
        if (!translate) {
          return;
        }
        this.bibleTranslationSelection.markManualSelection(
          translate.keyForSearch
        );
        this.store.dispatch(BibleActions.selectTranslate({ translate }));
      });

    this.bibleFormGroup.controls.book.valueChanges
      .pipe(
        filterEmpty(),
        filter(() => !this.disableFormEmitChange)
      )
      .subscribe((value) => {
        const book = (value && value.baseEntity) || null;
        this.store.dispatch(BibleActions.selectBook({ book }));
        this.store.dispatch(
          BibleActions.changePath({ path: [book.number.toString(), '1', '1'] })
        );
      });

    this.bibleFormGroup.controls.chapter.valueChanges
      .pipe(
        filterEmpty(),
        filter(() => !this.disableFormEmitChange)
      )
      .subscribe((value) => {
        this.store.dispatch(
          BibleActions.selectChapter({ chapter: value.baseEntity })
        );
      });

    this.store
      .select(selectSelectedPath)
      .pipe(
        withLatestFrom(this.bookList$, this.chapterList$),
        filter(() => !this.disableFormEmitChange),
        debounceTime(10)
      )
      .subscribe(([path, books, chapters]) => {
        if (path.length === 1) {
          this.bibleFormGroup.patchValue({ chapter: chapters[0] });
        }

        if (path.length === 3) {
          this.disableFormEmitChange = true;

          const book = books.find((book) => book.searchKey === path[0]);
          const chapter = chapters.find(
            (chapter) => chapter.searchKey === path[1]
          );

          this.bibleFormGroup.patchValue({
            book,
            chapter,
          });

          setTimeout(() => {
            this.disableFormEmitChange = false;
          });
        }
      });

    this.bibleFormGroup.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef), filterEmpty())
      .subscribe((value) => {
        this.sidebarService.updateData({
          bibleForm: {
            book: value?.book || null,
            chapter: value?.chapter || null,
            translate: value?.translate || null,
            content: value?.content || [],
          },
        });
      });

    this.actions$
      .pipe(
        ofType(BibleActions.requestAutoStartCasting),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ path }) => {
        this.pendingAutoStartPath = path;
      });
  }

  isActivePage() {
    return this.router.isActive(
      [Pages.MAIN, Pages.BIBLE_FEATURE, Pages.BIBLE].join('/'),
      {
        paths: 'exact',
        queryParams: 'exact',
        fragment: 'ignored',
        matrixParams: 'ignored',
      }
    );
  }

  ngOnInit(): void {
    // Translation/book metadata arrives before the initial chapter and verse.
    combineLatest([
      this.store.select(selectChapterLoading),
      this.store.select(selectSelectedBibleVerse),
    ]).pipe(
      filter(([loading, verse]) => !loading && !!verse),
      take(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.loadingStatusService.finishInitialLoading());

    this.onboardingHelpService.helpRequested$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((context) => {
        if (context !== 'bible') {
          return;
        }

        if (!this.isActivePage()) {
          return;
        }

        this.bibleOnboarding.start();
      });

    this.bibleFormGroup.controls.translate.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef), filterEmpty(), skip(1))
      .subscribe(() => {
        this.bibleOnboarding.tryNext('bible:translate');
      });

    this.store
      .select(selectSelectedHistoryKey)
      .pipe(takeUntilDestroyed(this.destroyRef), filterEmpty(), skip(1))
      .subscribe(() => {
        if (!this.isActivePage()) {
          return;
        }

        this.bibleOnboarding.tryNext('bible:history');
      });

    fromEvent<KeyboardEvent>(window, 'keydown', {
      capture: true,
    } as AddEventListenerOptions)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        filter((e) => e.key === 'Shift'),
        filter(() => this.isActivePage())
      )
      .subscribe((e) => {
        e.stopPropagation();
        e.preventDefault();
      });

    fromEvent<KeyboardEvent>(window, 'keydown')
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        withLatestFrom(
          this.store.select(selectChapterLoading),
          this.store.select(selectSelectedBibleVerse)
        )
      )
      .subscribe(([event, loading, verse]) => this.onPresenterKey(event, loading, verse));

    combineLatest([
      this.store.select(selectSelectedPath),
      this.store.select(selectSelectedBibleVerse),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([path, verse]) => {
        if (!this.pendingAutoStartPath || !verse) {
          return;
        }

        if (path.join(':') !== this.pendingAutoStartPath.join(':')) {
          return;
        }

        if (verse.path.join(':') !== this.pendingAutoStartPath.join(':')) {
          return;
        }

        this.pendingAutoStartPath = null;
        this.onStartCasting(verse);
      });
  }

  onPresenterKey(event: KeyboardEvent, loading: boolean, verse: BibleVerse | null | undefined): void {
    if (loading || !verse || !this.isActivePage()) return;
    const command = presenterCommand(event);
    if (!command || command === 'blackout') return;
    // Cancel native scrolling/focus synchronously, before any async navigation.
    event.preventDefault();
    switch (command) {
      case 'next': case 'prev': this.onNavigateSlide(command, verse); break;
      case 'start': this.onStartCasting(); break;
      case 'pause': this.onPauseCasting(); break;
    }
  }

  ngAfterViewInit() {
    let previousLang: string | null = null;
    const lang$ = this.bibleTranslationSelection?.observeLanguage() ?? of(null);

    combineLatest([this.bibleTranslates$, lang$])
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        withLatestFrom(this.store.select(selectSelectedTranslate))
      )
      .subscribe(([[data, lang], currentTranslate]) => {
        const langChanged =
          previousLang !== null && lang !== null && previousLang !== lang;
        previousLang = lang;

        this.bibleTranslates = [...data];
        if (!data.length) {
          this.loadingStatusService.finishInitialLoading();
          return;
        }

        const localeChanged =
          langChanged ||
          (lang !== null &&
            (this.bibleTranslationSelection?.hasLocaleChanged(lang) ?? false));
        const formTranslateKey =
          this.bibleFormGroup.controls.translate.value?.baseEntity?.keyForSearch;
        const storeTranslateKey = currentTranslate?.keyForSearch;
        const manualKey =
          lang !== null
            ? this.bibleTranslationSelection?.getManualSelectionKey(lang) ??
              null
            : null;
        const preferredKey = localeChanged
          ? null
          : manualKey ?? formTranslateKey ?? storeTranslateKey ?? undefined;
        const catalog = data.map((el) => el.baseEntity);
        const resolvedTranslate = this.bibleTranslationSelection
          ? this.bibleTranslationSelection.resolveTranslation(catalog, {
              preferredLocale: lang,
              preferredKey,
            })
          : resolveBibleTranslation(catalog, { preferredKey });
        const translate = resolvedTranslate
          ? data.find(
              (el) =>
                el.baseEntity.keyForSearch === resolvedTranslate.keyForSearch
            )
          : undefined;

        if (!translate) {
          return;
        }

        const resolvedKey = translate.baseEntity.keyForSearch;
        const needsStoreDispatch = storeTranslateKey !== resolvedKey;
        const needsFormSync = formTranslateKey !== resolvedKey;

        if (needsFormSync) {
          if (needsStoreDispatch) {
            this.bibleFormGroup.patchValue(
              {
                translate,
                book: null,
              },
              { emitEvent: false }
            );
          } else {
            this.bibleFormGroup.patchValue(
              {
                translate,
              },
              { emitEvent: false }
            );
          }
        }

        if (needsStoreDispatch) {
          // Initial selection must not be dropped by the temporary form-sync guard.
          // Dispatch explicitly after lazy route providers have been registered.
          this.store.dispatch(
            BibleActions.selectTranslate({ translate: translate.baseEntity })
          );
        }
      });
  }

  onStartCasting(targetVerse?: BibleVerse) {
    combineLatest([
      targetVerse
        ? of(targetVerse)
        : this.store
            .select(selectSelectedBibleVerse)
            .pipe(filterEmpty(), take(1)),
      this.store.select(selectSelectedBook).pipe(filterEmpty(), take(1)),
      this.store.select(selectSelectedChapter).pipe(filterEmpty(), take(1)),
      this.sectionList$.pipe(take(1)),
      this.store.select(selectSecondaryTranslationSettings).pipe(take(1)),
      this.store.select(selectSecondaryTranslationCache).pipe(take(1)),
    ])
      .pipe(take(1))
      .subscribe(
        ([
          verse,
          book,
          chapter,
          sections,
          secondarySettings,
          secondaryCache,
        ]) => {
          if (sections.length) {
            const content = sections[0].content.map((el) => {
              return {
                ...el,
                text: [el.text],
                bookTitle: book.title,
              };
            });

            let secondaryContent: any = undefined;
            if (secondarySettings.enabled && secondarySettings.translate) {
              const cacheKey = createBibleSecondaryTranslationCacheKey(
                secondarySettings.translate,
                book,
                chapter
              );
              const cachedSections = secondaryCache[cacheKey];
              if (cachedSections) {
                secondaryContent = {
                  translate: secondarySettings.translate,
                  content: cachedSections.flatMap((section) =>
                    section.content.map((v) => ({
                      ...v,
                      text: [v.text],
                      bookTitle: book.title,
                    }))
                  ),
                };
              }
            }

            this.store.dispatch(
              BibleActions.openCasting({
                book,
                chapter,
                fromIndex: verse.number,
                appearance: this.appearanceService.appearanceFor('bible')(),
                content,
                secondarySettings,
                secondaryContent,
              })
            );

            this.onFocusChapter();
          }
        }
      );
  }

  onChangeBookDisplayStyle() {
    this.booksLikeList = !this.booksLikeList;

    this.store
      .select(selectSelectedPath)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((path) => {
        setTimeout(() => {
          this.store.dispatch(BibleActions.changePath({ path }));
        });
      });
  }

  onFocusChapter() {
    setTimeout(() => {
      this.lyriBibleChapter()?.elRef.nativeElement.focus();
    }, 500);
  }

  onPauseCasting() {
    this.store.dispatch(BibleActions.pauseCasting());
    this.onFocusChapter();
  }

  onNavigateSlide(dir: 'prev' | 'next', selectedVerse: BibleVerse) {
    this.store.dispatch(BibleActions.resetVersesRange());
    const target = dir === 'prev' ? selectedVerse.prev : selectedVerse.next;
    if (!target) return;
    if (target.chapterChanged || target.bookChanged ||
      target.chapterId !== selectedVerse.chapterId || target.bookId !== selectedVerse.bookId) {
      // The existing auto-start subscription waits for this exact verse and path.
      this.store.dispatch(BibleActions.requestAutoStartCasting({ path: target.path }));
      this.store.dispatch(BibleActions.changePath({ path: target.path }));
    } else {
      this.store.dispatch(BibleActions.selectPrevOrNextVerse(target));
    }
  }
}
