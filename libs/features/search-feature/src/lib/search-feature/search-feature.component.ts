import { activeSongSearchPath } from '../song-search-route';
import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  OnInit,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { InputText, InputTextModule } from 'primeng/inputtext';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SongSearchService } from '../song-search.service';
import { BibleSearchService } from '../bible-search.service';
import { BibleSearchResultComponent } from '../components/bible-search-result/bible-search-result.component';
import { SongSearchResultComponent } from '../components/song-search-result/song-search-result.component';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  fromEvent,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Actions, ofType } from '@ngrx/effects';
import {
  BibleActions,
  BibleTranslationSelectionService,
  selectOptionalBibleBooks,
  selectOptionalBibleTranslate,
} from '@lyri-cast/bible-store';
import { SelectModule } from 'primeng/select';
import { Popover, PopoverModule } from 'primeng/popover';
import { InputIconModule } from 'primeng/inputicon';
import { BibleTranslateShort, ISongBookName } from '@lyri-cast/entities';
import { IUiLyriItemInList, IUiLyriListItem } from '@lyri-cast/form';
import { NavigationStart, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { SongActions, SongActionsEnum } from '@lyri-cast/song-store';
import { I18nService, Pages, TranslatePipe } from '@lyri-cast/common-browser';
import { IconFieldModule } from 'primeng/iconfield';
import { BibleQuickReferenceComponent } from '../components/bible-quick-reference/bible-quick-reference.component';

export enum SearchTypeTabs {
  BIBLE = 'bible',
  SONGS = 'songs',
  PROGRAMS = 'programs',
}

@Component({
  selector: 'lyri-search-feature',
  standalone: true,
  imports: [
    CommonModule,
    InputTextModule,
    ReactiveFormsModule,
    SelectButtonModule,
    FormsModule,
    BibleSearchResultComponent,
    SongSearchResultComponent,
    BibleQuickReferenceComponent,
    IconFieldModule,
    InputIconModule,
    SelectModule,
    PopoverModule,
    TranslatePipe,
  ],
  templateUrl: './search-feature.component.html',
  styleUrl: './search-feature.component.scss',
  providers: [BibleSearchService, SongSearchService],
})
export class SearchFeatureComponent implements OnInit, AfterViewInit {
  destroyRef = inject(DestroyRef);
  router = inject(Router);
  hostRef = inject(ElementRef<HTMLElement>);
  private readonly i18n = inject(I18nService);
  private readonly lang$ = toObservable(this.i18n.language);
  private readonly bibleTranslationSelection = inject(
    BibleTranslationSelectionService
  );

  store = inject(Store);

  bibleSearchSrv = inject(BibleSearchService);
  songSearchSrv = inject(SongSearchService);

  actions$ = inject(Actions);

  defaultTab = input<SearchTypeTabs>(SearchTypeTabs.BIBLE);

  input = viewChild.required(InputText);
  searchOverlay = viewChild.required('searchOverlay', { read: Popover });

  bibleQuickRef = viewChild(BibleQuickReferenceComponent);

  searchControl = new FormControl<string>('');

  books$ = this.store.select(selectOptionalBibleBooks);
  selectedTranslate$ = this.store.select(selectOptionalBibleTranslate);

  get tabOptions() {
    return [
      { label: this.i18n.t('search.bibleTab'), value: SearchTypeTabs.BIBLE },
      { label: this.i18n.t('search.songsTab'), value: SearchTypeTabs.SONGS },
      {
        label: this.i18n.t('search.programsTab'),
        value: SearchTypeTabs.PROGRAMS,
        disabled: true,
      },
    ];
  }
  lastTab = SearchTypeTabs.BIBLE;
  activeTab = new FormControl<SearchTypeTabs>(SearchTypeTabs.BIBLE);

  updateSearchResult$ = new BehaviorSubject<void>(void 0);

  selectedSongBook: IUiLyriItemInList<ISongBookName> | null = null;
  songBooks$: Observable<IUiLyriItemInList<ISongBookName>[]> = combineLatest([
    this.songSearchSrv.apiSrv.getAllSongBooks(),
    this.lang$,
  ]).pipe(
    map(([data]) => [
      {
        title: this.i18n.t('search.allBooks'),
        searchKey: 'all',
        baseEntity: {
          fileKey: 'all',
          humanName: 'all',
        },
      },
      ...data.map(
        (el) =>
          ({
            title: el.humanName,
            searchKey: el.fileKey,
            baseEntity: el,
          } as IUiLyriItemInList<ISongBookName>)
      ),
    ]),
    tap((data) => {
      const all = data.find((el) =>
        el.searchKey.toLowerCase().includes('all')
      );
      if (all && (!this.selectedSongBook || this.selectedSongBook.searchKey === 'all')) {
        this.selectedSongBook = all;
        this.songSearchSrv.isLoading.set(false);
      }
    }),
    map((data) => data.sort((a, b) => a.title.localeCompare(b.title)))
  );

  async onQuickNavigate(path: string[]): Promise<void> {
    await this.goToBiblePath(path);
    this.searchOverlay().hide();
  }

  private async goToBiblePath(path: string[]): Promise<void> {
    const pagePath = [Pages.MAIN, Pages.BIBLE_FEATURE, Pages.BIBLE];
    const isBiblePage = this.router.isActive(pagePath.join('/'), {
      paths: 'exact',
      queryParams: 'exact',
      fragment: 'ignored',
      matrixParams: 'ignored',
    });
    if (!isBiblePage) {
      await this.router.navigate(pagePath);
    }
    this.store.dispatch(BibleActions.changePath({ path }));
  }

  readonly SearchTypeTabs = SearchTypeTabs;

  selectedTranslate: IUiLyriListItem<BibleTranslateShort> | null = null;
  private readonly selectedTranslateItem$ =
    new BehaviorSubject<IUiLyriListItem<BibleTranslateShort> | null>(null);
  bibleTranslates$: Observable<IUiLyriListItem<BibleTranslateShort>[]> =
    this.bibleSearchSrv.apiSrv.getTranslates().pipe(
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
      shareReplay({ bufferSize: 1, refCount: true })
    );

  constructor() {
    let first = true;
    effect(() => {
      const tab = this.defaultTab();
      if (first) {
        this.onSelectTab({ value: tab });
        first = false;
      }
    });

    this.router.events
      .pipe(
        takeUntilDestroyed(),
        filter((e) => e instanceof NavigationStart)
      )
      .subscribe(() => {
        this.searchOverlay().hide();
      });
  }

  private initBibleTranslateSync(): void {
    let previousLang: string | null = null;

    combineLatest([
      this.bibleTranslates$,
      this.selectedTranslate$,
      this.bibleTranslationSelection.observeLanguage(),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([translates, storeTranslate, lang]) => {
        const langChanged = previousLang !== null && previousLang !== lang;
        previousLang = lang;

        if (!translates.length) {
          this.selectedTranslate = null;
          this.selectedTranslateItem$.next(null);
          return;
        }

        const localeChanged =
          langChanged || this.bibleTranslationSelection.hasLocaleChanged(lang);
        const manualKey =
          this.bibleTranslationSelection.getManualSelectionKey(lang);
        const preferredKey = localeChanged
          ? null
          : manualKey ??
            storeTranslate?.keyForSearch ??
            this.selectedTranslate?.baseEntity.keyForSearch ??
            null;

        const catalog = translates.map((item) => item.baseEntity);
        const resolved = this.bibleTranslationSelection.resolveTranslation(
          catalog,
          {
            preferredLocale: lang,
            preferredKey,
          }
        );

        const resolvedItem = resolved
          ? translates.find(
              (item) => item.baseEntity.keyForSearch === resolved.keyForSearch
            ) ?? null
          : null;

        if (!resolvedItem) {
          this.selectedTranslate = null;
          this.selectedTranslateItem$.next(null);
          return;
        }

        this.selectedTranslate = resolvedItem;
        if (
          this.selectedTranslateItem$.value?.baseEntity.keyForSearch !==
          resolvedItem.baseEntity.keyForSearch
        ) {
          this.selectedTranslateItem$.next(resolvedItem);
        }

        if (
          storeTranslate?.keyForSearch !==
          resolvedItem.baseEntity.keyForSearch
        ) {
          this.store.dispatch(
            BibleActions.selectTranslate({
              translate: resolvedItem.baseEntity,
            })
          );
        }
      });
  }

  ngOnInit(): void {
    this.initBibleTranslateSync();

    const query$ = this.searchControl.valueChanges.pipe(
      debounceTime(500),
      map((el) => el || ''),
      distinctUntilChanged()
    );

    const translate$ = this.selectedTranslateItem$.pipe(
      map((item) => item?.baseEntity ?? null),
      distinctUntilChanged(
        (prev, curr) => prev?.keyForSearch === curr?.keyForSearch
      )
    );

    const updateToken$ = this.updateSearchResult$
      .asObservable()
      .pipe(map((_, index) => index));

    combineLatest([
      updateToken$,
      this.activeTab.valueChanges.pipe(startWith(this.lastTab)),
      query$,
      translate$,
    ])
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        distinctUntilChanged((prev, curr) => {
          if (
            prev[0] !== curr[0] ||
            prev[1] !== curr[1] ||
            prev[2] !== curr[2]
          ) {
            return false;
          }
          if (curr[1] !== SearchTypeTabs.BIBLE) {
            return true;
          }
          return prev[3]?.keyForSearch === curr[3]?.keyForSearch;
        }),
        switchMap(([_, tab, value, translate]) => {
          if (tab === SearchTypeTabs.BIBLE) {
            return this.bibleSearchSrv
              .search(value, translate)
              .pipe(catchError(() => of(null)));
          }
          if (tab === SearchTypeTabs.SONGS) {
            return this.songSearchSrv
              .search(value)
              .pipe(catchError(() => of(null)));
          }
          return of(null);
        })
      )
      .subscribe();
  }

  ngAfterViewInit(): void {
    fromEvent<KeyboardEvent>(window, 'keydown')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .pipe(filter((event) => event.ctrlKey && event.code === 'KeyF'))
      .subscribe((event) => {
        event.preventDefault();
        if (activeSongSearchPath(this.router.url)) this.activeTab.setValue(SearchTypeTabs.SONGS);
        this.focusSearchInput();
        this.searchOverlay().show(event, this.input().el.nativeElement);
      });

    fromEvent<MouseEvent>(document, 'mousedown')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        const overlay = this.searchOverlay();
        const target = event.target;

        if (!overlay.overlayVisible || !(target instanceof Node)) {
          return;
        }

        const clickedInsideInput = this.hostRef.nativeElement.contains(target);
        const clickedInsideOverlay = overlay.container?.contains(target) ?? false;

        if (clickedInsideInput || clickedInsideOverlay) {
          return;
        }

        overlay.hide();
        this.input().el.nativeElement.blur();
      });
  }

  private focusSearchInput(): void {
    const inputEl = this.input().el.nativeElement;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        inputEl.focus();
      });
    });

    setTimeout(() => inputEl.focus(), 0);
    setTimeout(() => inputEl.focus(), 50);
  }

  onFocusInput(): void {
    const inputEl = this.input().el.nativeElement as HTMLInputElement;
    const valueLength = (inputEl.value ?? '').length;
    if (!valueLength) return;

    // Даем браузеру завершить обработку focus, потом выделяем весь текст.
    // Навигация стрелками влево/вправо после этого работает штатно.
    setTimeout(() => {
      if (document.activeElement !== inputEl) return;
      try {
        inputEl.setSelectionRange(0, valueLength);
      } catch {
        // ignore
      }
    }, 0);
  }

  onKeydown(event: KeyboardEvent): void {
    event.stopPropagation();

    if (this.activeTab.value === SearchTypeTabs.BIBLE) {
      const handled = this.bibleQuickRef()?.handleKeydown(event);
      if (handled) {
        return;
      }
    }

    if (event.key === 'Escape') {
      this.searchOverlay().hide();
      this.input().el.nativeElement.blur();
    }
  }

  onClickInput(event: MouseEvent): void {
    event.stopPropagation();

    if (this.searchOverlay().overlayVisible) {
      return;
    }

    const isBiblePath = this.router.isActive(
      [Pages.MAIN, Pages.BIBLE_FEATURE, Pages.BIBLE].join('/'),
      {
        paths: 'exact',
        queryParams: 'exact',
        fragment: 'ignored',
        matrixParams: 'ignored',
      }
    );
    const isSongPath = activeSongSearchPath(this.router.url) !== null;

    if (isBiblePath) {
      this.activeTab.setValue(SearchTypeTabs.BIBLE);
    } else if (isSongPath) {
      this.activeTab.setValue(SearchTypeTabs.SONGS);
    } else {
      return;
    }

    this.searchOverlay().show(event, this.input().el.nativeElement);
    this.focusSearchInput();
  }

  onOverlayShow(): void {
    this.focusSearchInput();
  }

  onSelectTab(tab: any) {
    if (!tab.value) {
      this.activeTab.setValue(this.lastTab);
      return;
    }

    this.lastTab = tab.value;
    this.activeTab.setValue(tab.value);
  }

  onTranslateSelect(translate: IUiLyriListItem<BibleTranslateShort> | null) {
    if (!translate) {
      return;
    }

    this.selectedTranslate = translate;
    this.bibleTranslationSelection.markManualSelection(
      translate.baseEntity.keyForSearch
    );
    this.selectedTranslateItem$.next(translate);
    this.store.dispatch(
      BibleActions.selectTranslate({
        translate: translate.baseEntity,
      })
    );
  }

  onSongBookSelect(book: IUiLyriItemInList<ISongBookName>) {
    this.songSearchSrv.isLoading.set(true);

    if (book.searchKey === 'all') {
      this.songSearchSrv.isSelectBookForSearch = false;

      this.updateSearchResult$.next();
      return;
    }

    this.songSearchSrv.isSelectBookForSearch = true;

    this.store.dispatch(
      SongActions[SongActionsEnum.selectBook]({
        fileKey: book.searchKey,
        humanName: book.title,
      })
    );
    this.updateSearchResult$.next();
  }
}
