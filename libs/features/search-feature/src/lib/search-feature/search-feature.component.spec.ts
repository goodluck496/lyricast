import { DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Actions } from '@ngrx/effects';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { of, Subject, throwError } from 'rxjs';
import {
  BibleActions,
  BibleTranslationSelectionService,
  selectOptionalBibleBooks,
  selectOptionalBibleTranslate,
} from '@lyri-cast/bible-store';
import { AppLanguage, I18nService } from '@lyri-cast/common-browser';
import { BibleApiService } from '@lyri-cast/data-access-bible';
import { BibleSearchDto, BibleTranslateShort } from '@lyri-cast/entities';
import { IUiLyriListItem } from '@lyri-cast/form';
import { BibleSearchService } from '../bible-search.service';
import { SongSearchService } from '../song-search.service';
import {
  SearchFeatureComponent,
  SearchTypeTabs,
} from './search-feature.component';

function makeTranslate(
  overrides: Partial<BibleTranslateShort> & {
    keyForSearch: string;
    lang: string;
  }
): BibleTranslateShort {
  return {
    title: overrides.keyForSearch,
    sourceTitle: overrides.keyForSearch,
    version: '1',
    isDefault: false,
    isClassicBookOrder: true,
    ...overrides,
  };
}

function makeResult(search: string, bookShortName: string): BibleSearchDto {
  return {
    search,
    sections: [
      {
        bookId: 1,
        bookShortName,
        chapterId: 1,
        content: {
          contentType: 'line',
          bookId: 1,
          chapterId: 1,
          number: 1,
          text: `${bookShortName}: ${search}`,
          path: ['1', '1', '1'],
        },
      },
    ],
  };
}

describe('SearchFeatureComponent translation sync and search lifecycle', () => {
  const ruSynodal = makeTranslate({
    keyForSearch: 'rst',
    title: 'Синодальный перевод',
    lang: 'ru-RU',
    isDefault: true,
  });
  const enKjv = makeTranslate({
    keyForSearch: 'kjv',
    title: 'King James Version',
    lang: 'en-US',
  });
  const kyBible = makeTranslate({
    keyForSearch: 'kyrgyz',
    title: 'Ыйык Китеп',
    lang: 'kg',
  });
  const kkBible = makeTranslate({
    keyForSearch: 'kazakh',
    title: 'Киелі Кітап',
    lang: 'kz',
  });

  const allTranslates = [ruSynodal, enKjv, kyBible, kkBible];

  function setup(options?: {
    initialLang?: AppLanguage;
    catalog?: BibleTranslateShort[];
    storeTranslate?: BibleTranslateShort | null;
    apiSearch?: jest.Mock;
  }) {
    const langSignal = signal<AppLanguage>(options?.initialLang ?? 'ru');
    const catalog = options?.catalog ?? allTranslates;
    const apiSearchMock =
      options?.apiSearch ??
      jest.fn((translate: BibleTranslateShort, req: { query: string }) =>
        of(makeResult(req.query, translate.keyForSearch))
      );

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideMockStore({
          selectors: [
            {
              selector: selectOptionalBibleTranslate,
              value: options?.storeTranslate ?? null,
            },
            {
              selector: selectOptionalBibleBooks,
              value: [],
            },
          ],
        }),
        BibleTranslationSelectionService,
        BibleSearchService,
        {
          provide: BibleApiService,
          useValue: {
            getTranslates: jest.fn(() => of(catalog)),
            search: apiSearchMock,
          },
        },
        {
          provide: SongSearchService,
          useValue: {
            isLoading: signal(false),
            isSelectBookForSearch: false,
            apiSrv: { getAllSongBooks: jest.fn(() => of([])) },
            search: jest.fn(() => of(null)),
          },
        },
        {
          provide: I18nService,
          useValue: {
            language: langSignal.asReadonly(),
            t: (key: string) => key,
          },
        },
        {
          provide: Actions,
          useValue: new Subject(),
        },
        {
          provide: ElementRef,
          useValue: new ElementRef(document.createElement('div')),
        },
      ],
    });

    const store = TestBed.inject(MockStore);
    const dispatchSpy = jest.spyOn(store, 'dispatch');
    const selectionService = TestBed.inject(BibleTranslationSelectionService);
    const bibleSearchSrv = TestBed.inject(BibleSearchService);

    const component = TestBed.runInInjectionContext(() => {
      const instance = new SearchFeatureComponent();
      instance.destroyRef = inject(DestroyRef);
      return instance;
    });

    return {
      component,
      store,
      dispatchSpy,
      selectionService,
      bibleSearchSrv,
      apiSearchMock,
      langSignal,
    };
  }

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    TestBed.resetTestingModule();
  });

  it.each<[AppLanguage, string]>([
    ['ru', 'rst'],
    ['en', 'kjv'],
    ['ky', 'kyrgyz'],
    ['kk', 'kazakh'],
  ])(
    'resolves initial Bible translation for locale %s via shared service',
    (locale, expectedKey) => {
      const { component, dispatchSpy } = setup({ initialLang: locale });

      component.ngOnInit();

      expect(component.selectedTranslate?.baseEntity.keyForSearch).toBe(
        expectedKey
      );
      expect(dispatchSpy).toHaveBeenCalledTimes(1);
      expect(dispatchSpy).toHaveBeenCalledWith(
        BibleActions.selectTranslate({
          translate: allTranslates.find((t) => t.keyForSearch === expectedKey)!,
        })
      );
    }
  );

  it('syncs with existing store translation without duplicate dispatch', () => {
    const { component, dispatchSpy } = setup({
      initialLang: 'ky',
      storeTranslate: enKjv,
    });

    component.ngOnInit();

    expect(component.selectedTranslate?.baseEntity.keyForSearch).toBe('kjv');
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it('handles empty translation catalog without dispatching', () => {
    const { component, dispatchSpy } = setup({
      initialLang: 'en',
      catalog: [],
    });

    component.ngOnInit();

    expect(component.selectedTranslate).toBeNull();
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it('repeats active Bible query and cancels stale in-flight request on manual translation switch', () => {
    const rstSubject = new Subject<BibleSearchDto>();
    const kjvSubject = new Subject<BibleSearchDto>();
    const apiSearch = jest.fn((translate: BibleTranslateShort) =>
      translate.keyForSearch === 'rst'
        ? rstSubject.asObservable()
        : kjvSubject.asObservable()
    );

    const { component, selectionService, bibleSearchSrv, dispatchSpy } = setup({
      initialLang: 'ru',
      apiSearch,
    });

    component.activeTab.setValue(SearchTypeTabs.BIBLE);
    component.ngOnInit();

    component.searchControl.setValue('light');
    jest.advanceTimersByTime(500);

    expect(apiSearch).toHaveBeenCalledTimes(1);
    expect(apiSearch).toHaveBeenLastCalledWith(ruSynodal, { query: 'light' });
    expect(rstSubject.observed).toBe(true);
    expect(bibleSearchSrv.isLoading()).toBe(true);

    const kjvItem: IUiLyriListItem<BibleTranslateShort> = {
      title: enKjv.title,
      searchKey: enKjv.keyForSearch,
      baseEntity: enKjv,
    };

    component.onTranslateSelect(kjvItem);

    expect(selectionService.getManualSelectionKey()).toBe('kjv');
    expect(dispatchSpy).toHaveBeenLastCalledWith(
      BibleActions.selectTranslate({ translate: enKjv })
    );
    expect(rstSubject.observed).toBe(false);
    expect(kjvSubject.observed).toBe(true);
    expect(apiSearch).toHaveBeenCalledTimes(2);
    expect(apiSearch).toHaveBeenLastCalledWith(enKjv, { query: 'light' });

    const kjvResult = makeResult('light', 'Gen');
    kjvSubject.next(kjvResult);
    kjvSubject.complete();

    expect(bibleSearchSrv.searchResult$.value).toEqual(kjvResult);
    expect(bibleSearchSrv.isLoading()).toBe(false);
  });

  it('updates auto-selected translation and repeats active search when UI locale changes without manual selection', () => {
    const { component, langSignal, apiSearchMock, store } = setup({
      initialLang: 'ru',
    });

    component.activeTab.setValue(SearchTypeTabs.BIBLE);
    component.ngOnInit();

    // Simulate store accepting initial auto-selected ruSynodal
    store.overrideSelector(selectOptionalBibleTranslate, ruSynodal);
    store.refreshState();

    component.searchControl.setValue('peace');
    jest.advanceTimersByTime(500);

    expect(apiSearchMock).toHaveBeenCalledTimes(1);
    expect(apiSearchMock).toHaveBeenLastCalledWith(ruSynodal, {
      query: 'peace',
    });

    // Switch UI locale to 'en' (no manual selection was made)
    langSignal.set('en');
    TestBed.flushEffects();

    expect(component.selectedTranslate?.baseEntity.keyForSearch).toBe('kjv');
    expect(apiSearchMock).toHaveBeenCalledTimes(2);
    expect(apiSearchMock).toHaveBeenLastCalledWith(enKjv, { query: 'peace' });
  });

  it('resets manual translation choice, updates store and repeats active Bible search when UI locale changes', () => {
    const {
      component,
      langSignal,
      selectionService,
      dispatchSpy,
      apiSearchMock,
      store,
    } = setup({ initialLang: 'ru' });

    component.activeTab.setValue(SearchTypeTabs.BIBLE);
    component.ngOnInit();

    const kjvItem: IUiLyriListItem<BibleTranslateShort> = {
      title: enKjv.title,
      searchKey: enKjv.keyForSearch,
      baseEntity: enKjv,
    };
    component.onTranslateSelect(kjvItem);
    store.overrideSelector(selectOptionalBibleTranslate, enKjv);
    store.refreshState();

    component.searchControl.setValue('grace');
    jest.advanceTimersByTime(500);

    expect(apiSearchMock).toHaveBeenCalledTimes(1);
    expect(apiSearchMock).toHaveBeenLastCalledWith(enKjv, { query: 'grace' });

    langSignal.set('kk');
    TestBed.flushEffects();

    expect(selectionService.getManualSelectionKey('kk')).toBeNull();
    expect(component.selectedTranslate?.baseEntity.keyForSearch).toBe('kazakh');
    expect(dispatchSpy).toHaveBeenLastCalledWith(
      BibleActions.selectTranslate({ translate: kkBible })
    );
    expect(apiSearchMock).toHaveBeenCalledTimes(2);
    expect(apiSearchMock).toHaveBeenLastCalledWith(kkBible, { query: 'grace' });
  });

  it('does not re-run song search when UI locale changes on SONGS tab while onSongBookSelect still refreshes', () => {
    const { component, langSignal } = setup({ initialLang: 'ru' });
    const songSearchSrv = TestBed.inject(SongSearchService);

    component.ngOnInit();
    TestBed.flushEffects();
    component.onSelectTab({ value: SearchTypeTabs.SONGS });

    component.searchControl.setValue('hymn');
    jest.advanceTimersByTime(500);

    expect(songSearchSrv.search).toHaveBeenCalledTimes(1);
    expect(songSearchSrv.search).toHaveBeenLastCalledWith('hymn');

    langSignal.set('en');
    TestBed.flushEffects();

    expect(component.selectedTranslate?.baseEntity.keyForSearch).toBe('kjv');
    expect(songSearchSrv.search).toHaveBeenCalledTimes(1);

    component.onSongBookSelect({
      title: 'All',
      searchKey: 'all',
      baseEntity: { fileKey: 'all', humanName: 'all' },
    });

    expect(songSearchSrv.search).toHaveBeenCalledTimes(2);
  });

  it('ignores stale store translation on init after A -> B -> A locale change', () => {
    const { component, langSignal, selectionService, dispatchSpy, store } =
      setup({
        initialLang: 'ru',
        storeTranslate: enKjv,
      });

    TestBed.flushEffects();
    selectionService.markManualSelection('kjv');

    langSignal.set('kk');
    TestBed.flushEffects();
    langSignal.set('ru');
    TestBed.flushEffects();

    store.overrideSelector(selectOptionalBibleTranslate, enKjv);
    store.refreshState();

    component.ngOnInit();

    expect(component.selectedTranslate?.baseEntity.keyForSearch).toBe('rst');
    expect(dispatchSpy).toHaveBeenCalledWith(
      BibleActions.selectTranslate({ translate: ruSynodal })
    );
  });

  it('keeps search stream alive after an API error so subsequent queries succeed', () => {
    const kjvResult = makeResult('hope', 'Rom');
    const apiSearch = jest
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('timeout')))
      .mockReturnValueOnce(of(kjvResult));

    const { component, bibleSearchSrv } = setup({
      initialLang: 'ru',
      apiSearch,
    });

    component.activeTab.setValue(SearchTypeTabs.BIBLE);
    component.ngOnInit();

    component.searchControl.setValue('hope');
    jest.advanceTimersByTime(500);

    expect(apiSearch).toHaveBeenCalledTimes(1);
    expect(bibleSearchSrv.isLoading()).toBe(false);
    expect(bibleSearchSrv.searchResult$.value).toEqual({
      search: 'hope',
      sections: [],
    });

    const kjvItem: IUiLyriListItem<BibleTranslateShort> = {
      title: enKjv.title,
      searchKey: enKjv.keyForSearch,
      baseEntity: enKjv,
    };
    component.onTranslateSelect(kjvItem);

    expect(apiSearch).toHaveBeenCalledTimes(2);
    expect(bibleSearchSrv.searchResult$.value).toEqual(kjvResult);
    expect(bibleSearchSrv.isLoading()).toBe(false);
  });
});
