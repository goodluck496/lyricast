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
  combineLatest,
  debounceTime,
  distinctUntilChanged,
  filter,
  fromEvent,
  map,
  Observable,
  of,
  startWith,
  switchMap,
  tap,
} from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Actions, ofType } from '@ngrx/effects';
import { BibleActions, selectOptionalBibleBooks, selectOptionalBibleTranslate } from '@lyri-cast/bible-store';
import { SelectModule } from 'primeng/select';
import { Popover, PopoverModule } from 'primeng/popover';
import { InputIconModule } from 'primeng/inputicon';
import { BibleTranslateShort, ISongBookName } from '@lyri-cast/entities';
import { IUiLyriItemInList, IUiLyriListItem } from '@lyri-cast/form';
import { NavigationStart, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { SongActions, SongActionsEnum } from '@lyri-cast/song-store';
import { Pages } from '@lyri-cast/common-browser';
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
  ],
  templateUrl: './search-feature.component.html',
  styleUrl: './search-feature.component.scss',
  providers: [BibleSearchService, SongSearchService],
})
export class SearchFeatureComponent implements OnInit, AfterViewInit {
  destroyRef = inject(DestroyRef);
  router = inject(Router);
  hostRef = inject(ElementRef<HTMLElement>);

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

  tabOptions = [
    { label: 'Библия', value: SearchTypeTabs.BIBLE },
    { label: 'Песни', value: SearchTypeTabs.SONGS },
    { label: 'Программы', value: SearchTypeTabs.PROGRAMS, disabled: true },
  ];
  lastTab = SearchTypeTabs.BIBLE;
  activeTab = new FormControl<SearchTypeTabs>(SearchTypeTabs.BIBLE);

  updateSearchResult$ = new BehaviorSubject<void>(void 0);

  selectedSongBook: IUiLyriItemInList<ISongBookName> | null = null;
  songBooks$: Observable<IUiLyriItemInList<ISongBookName>[]> =
    this.songSearchSrv.apiSrv.getAllSongBooks().pipe(
      map((data) => [
        {
          title: 'Все сборники',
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
        if (all) {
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
      tap((data) => {
        if (!data.length) return;

        let synodalTranslate = data.find((el) => el.baseEntity.isDefault);
        if (!synodalTranslate) {
          synodalTranslate = data.find((el) => {
            const k = (el.searchKey + ' ' + (el.title || '')).toLowerCase();
            return k.includes('rst') || k.includes('synodal') || k.includes('синодальн');
          });
        }
        if (!synodalTranslate) {
          synodalTranslate = data[0];
        }

        if (synodalTranslate && (!this.selectedTranslate || this.selectedTranslate.baseEntity.keyForSearch !== synodalTranslate.baseEntity.keyForSearch)) {
          this.selectedTranslate = synodalTranslate;

          this.store.dispatch(
            BibleActions.selectTranslate({
              translate: synodalTranslate.baseEntity,
            })
          );
        }
      })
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

  ngOnInit(): void {
    combineLatest([
      this.updateSearchResult$.asObservable(),
      this.activeTab.valueChanges.pipe(startWith(this.lastTab)),
      this.searchControl.valueChanges.pipe(
        distinctUntilChanged(),
        map(el => el || '')
      ),
    ])
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        debounceTime(500),
        switchMap(([_, tab, value]) => {
          if (tab === SearchTypeTabs.BIBLE) {
            return this.bibleSearchSrv.search(
              value,
              this.selectedTranslate?.baseEntity ?? null
            );
          }
          if (tab === SearchTypeTabs.SONGS) {
            return this.songSearchSrv.search(value);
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

  onTranslateSelect(translate: IUiLyriItemInList<BibleTranslateShort>) {
    this.bibleSearchSrv.isLoading.set(true);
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
