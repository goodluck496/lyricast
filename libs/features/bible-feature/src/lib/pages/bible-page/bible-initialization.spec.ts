import { DestroyRef, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { of, BehaviorSubject } from 'rxjs';
import {
  BibleActions,
  BibleTranslationSelectionService,
} from '@lyri-cast/bible-store';
import { AppLanguage, I18nService } from '@lyri-cast/common-browser';
import { BibleTranslateShort } from '@lyri-cast/entities';
import { IUiLyriListItem } from '@lyri-cast/form';
import { BiblePageComponent } from './bible-page.component';

jest.mock('@lyri-cast/form', () => ({
  DashBoxComponent: class {},
  ListBoxComponent: class {},
  DashBoxTemplates: {},
  ListBoxTemplates: {},
}));

function makeTranslate(
  overrides: Partial<BibleTranslateShort> & { keyForSearch: string; lang: string }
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

function toListItem(
  translate: BibleTranslateShort
): IUiLyriListItem<BibleTranslateShort> {
  return {
    title: translate.title || translate.sourceTitle,
    searchKey: translate.keyForSearch,
    baseEntity: translate,
  };
}

describe('Bible initialization after opening songs first', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it.each([true, false])(
    'loads the initial translation with form synchronization guard = %s',
    (disabled) => {
      const translate: BibleTranslateShort = {
        keyForSearch: 'synodal',
        title: 'Синодальный',
        sourceTitle: 'Синодальный',
        lang: 'ru',
        version: '1',
        isDefault: true,
        isClassicBookOrder: true,
      };
      const item = toListItem(translate);
      const form = new FormGroup({
        translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
          null
        ),
        book: new FormControl(null),
      });
      const store = { select: () => of(null), dispatch: jest.fn() };
      // Reproduce the window where path synchronization suppresses form events.
      form.controls.translate.valueChanges.subscribe((value) => {
        if (!disabled && value)
          store.dispatch(
            BibleActions.selectTranslate({ translate: value.baseEntity })
          );
      });
      const page = {
        bibleTranslates$: of([item]),
        bibleTranslates: [],
        bibleFormGroup: form,
        disableFormEmitChange: disabled,
        destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
        store,
      };
      BiblePageComponent.prototype.ngAfterViewInit.call(page);
      expect(form.controls.translate.value).toEqual(item);
      expect(store.dispatch).toHaveBeenCalledTimes(1);
      expect(store.dispatch).toHaveBeenCalledWith(
        BibleActions.selectTranslate({ translate })
      );
    }
  );
});

describe('BiblePageComponent locale-aware initial translation selection', () => {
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

  function createSelectionService(initialLang: AppLanguage) {
    const langSignal = signal<AppLanguage>(initialLang);
    TestBed.configureTestingModule({
      providers: [
        BibleTranslationSelectionService,
        {
          provide: I18nService,
          useValue: {
            language: langSignal.asReadonly(),
          },
        },
      ],
    });
    return {
      service: TestBed.inject(BibleTranslationSelectionService),
      langSignal,
    };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it.each<[AppLanguage, string]>([
    ['ru', 'rst'],
    ['en', 'kjv'],
    ['ky', 'kyrgyz'],
    ['kk', 'kazakh'],
  ])(
    'selects matching installed translation for locale %s on first entry with single dispatch',
    (locale, expectedKey) => {
      const { service } = createSelectionService(locale);
      const items = [ruSynodal, enKjv, kyBible, kkBible].map(toListItem);
      const form = new FormGroup({
        translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
          null
        ),
        book: new FormControl(null),
      });
      const store = { select: () => of(null), dispatch: jest.fn() };
      const loadingStatusService = { finishInitialLoading: jest.fn() };

      const page = {
        bibleTranslates$: of(items),
        bibleTranslates: [],
        bibleFormGroup: form,
        disableFormEmitChange: false,
        destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
        store,
        loadingStatusService,
        bibleTranslationSelection: service,
      };

      BiblePageComponent.prototype.ngAfterViewInit.call(page);

      expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe(
        expectedKey
      );
      expect(store.dispatch).toHaveBeenCalledTimes(1);
      expect(store.dispatch).toHaveBeenCalledWith(
        BibleActions.selectTranslate({
          translate: items.find((i) => i.baseEntity.keyForSearch === expectedKey)!
            .baseEntity,
        })
      );
    }
  );

  it('handles empty catalog without dispatching selectTranslate', () => {
    const { service } = createSelectionService('ky');
    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
        null
      ),
      book: new FormControl(null),
    });
    const store = { select: () => of(null), dispatch: jest.fn() };
    const loadingStatusService = { finishInitialLoading: jest.fn() };

    const page = {
      bibleTranslates$: of([]),
      bibleTranslates: [],
      bibleFormGroup: form,
      disableFormEmitChange: false,
      destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
      store,
      loadingStatusService,
      bibleTranslationSelection: service,
    };

    BiblePageComponent.prototype.ngAfterViewInit.call(page);

    expect(form.controls.translate.value).toBeNull();
    expect(store.dispatch).not.toHaveBeenCalled();
    expect(loadingStatusService.finishInitialLoading).toHaveBeenCalledTimes(1);
  });

  it('falls back safely when no translation matches active locale', () => {
    const { service } = createSelectionService('kk');
    const items = [enKjv, ruSynodal].map(toListItem);
    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
        null
      ),
      book: new FormControl(null),
    });
    const store = { select: () => of(null), dispatch: jest.fn() };
    const loadingStatusService = { finishInitialLoading: jest.fn() };

    const page = {
      bibleTranslates$: of(items),
      bibleTranslates: [],
      bibleFormGroup: form,
      disableFormEmitChange: false,
      destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
      store,
      loadingStatusService,
      bibleTranslationSelection: service,
    };

    BiblePageComponent.prototype.ngAfterViewInit.call(page);

    expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe('rst');
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith(
      BibleActions.selectTranslate({ translate: ruSynodal })
    );
  });

  it('preserves existing store translation on re-activation without duplicate dispatch', () => {
    const { service } = createSelectionService('ky');
    const items = [ruSynodal, enKjv, kyBible].map(toListItem);
    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
        null
      ),
      book: new FormControl<unknown>('existing-book'),
    });
    const store = { select: () => of(enKjv), dispatch: jest.fn() };
    const loadingStatusService = { finishInitialLoading: jest.fn() };

    const page = {
      bibleTranslates$: of(items),
      bibleTranslates: [],
      bibleFormGroup: form,
      disableFormEmitChange: false,
      destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
      store,
      loadingStatusService,
      bibleTranslationSelection: service,
    };

    BiblePageComponent.prototype.ngAfterViewInit.call(page);

    expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe('kjv');
    expect(form.controls.book.value).toBe('existing-book');
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it('preserves manual user selection on re-activation even when locale differs', () => {
    const { service } = createSelectionService('kk');
    service.markManualSelection('kjv');
    const items = [ruSynodal, enKjv, kkBible].map(toListItem);
    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
        null
      ),
      book: new FormControl(null),
    });
    const store = { select: () => of(null), dispatch: jest.fn() };
    const loadingStatusService = { finishInitialLoading: jest.fn() };

    const page = {
      bibleTranslates$: of(items),
      bibleTranslates: [],
      bibleFormGroup: form,
      disableFormEmitChange: false,
      destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
      store,
      loadingStatusService,
      bibleTranslationSelection: service,
    };

    BiblePageComponent.prototype.ngAfterViewInit.call(page);

    expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe('kjv');
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith(
      BibleActions.selectTranslate({ translate: enKjv })
    );
  });

  it('updates form and dispatches new translation on live locale change (even after manual selection)', () => {
    const { service, langSignal } = createSelectionService('ru');
    const items = [ruSynodal, enKjv, kkBible].map(toListItem);
    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
        null
      ),
      book: new FormControl<unknown>('genesis'),
    });
    const storeTranslate$ = new BehaviorSubject<BibleTranslateShort | null>(
      null
    );
    const store = {
      select: () => storeTranslate$.asObservable(),
      dispatch: jest.fn((action: { translate?: BibleTranslateShort }) => {
        if (action.translate) {
          storeTranslate$.next(action.translate);
        }
      }),
    };
    const loadingStatusService = { finishInitialLoading: jest.fn() };

    const page = {
      bibleTranslates$: of(items),
      bibleTranslates: [],
      bibleFormGroup: form,
      disableFormEmitChange: false,
      destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
      store,
      loadingStatusService,
      bibleTranslationSelection: service,
    };

    BiblePageComponent.prototype.ngAfterViewInit.call(page);
    TestBed.flushEffects();

    expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe('rst');

    // Simulate user manual selection in 'ru'
    service.markManualSelection('kjv');
    form.controls.translate.setValue(toListItem(enKjv), { emitEvent: false });
    storeTranslate$.next(enKjv);
    store.dispatch.mockClear();

    // Switch locale to 'kk' while BiblePageComponent remains mounted (CustomReuseStrategy)
    langSignal.set('kk');
    TestBed.flushEffects();

    expect(service.getManualSelectionKey('kk')).toBeNull();
    expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe(
      'kazakh'
    );
    expect(form.controls.book.value).toBeNull();
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith(
      BibleActions.selectTranslate({ translate: kkBible })
    );
  });

  it('syncs cached form without duplicate dispatch when store was already updated on locale change', () => {
    const { service, langSignal } = createSelectionService('ru');
    const items = [ruSynodal, enKjv, kkBible].map(toListItem);
    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
        null
      ),
      book: new FormControl<unknown>('genesis'),
    });
    const storeTranslate$ = new BehaviorSubject<BibleTranslateShort | null>(
      ruSynodal
    );
    const store = {
      select: () => storeTranslate$.asObservable(),
      dispatch: jest.fn(),
    };
    const loadingStatusService = { finishInitialLoading: jest.fn() };

    const page = {
      bibleTranslates$: of(items),
      bibleTranslates: [],
      bibleFormGroup: form,
      disableFormEmitChange: false,
      destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
      store,
      loadingStatusService,
      bibleTranslationSelection: service,
    };

    BiblePageComponent.prototype.ngAfterViewInit.call(page);
    TestBed.flushEffects();
    store.dispatch.mockClear();

    // Simulate SearchFeatureComponent updating store before BiblePageComponent reacts
    storeTranslate$.next(kkBible);
    langSignal.set('kk');
    TestBed.flushEffects();

    expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe(
      'kazakh'
    );
    expect(store.dispatch).not.toHaveBeenCalled();
  });

  it('ignores stale store translation on re-activation after locale change before flushEffects', () => {
    const { service, langSignal } = createSelectionService('ru');
    const items = [ruSynodal, enKjv, kkBible].map(toListItem);
    TestBed.flushEffects();

    // First activation on 'ru'
    expect(
      service.resolveTranslation([ruSynodal, enKjv, kkBible])?.keyForSearch
    ).toBe('rst');

    // Locale changes to 'kk', and BiblePageComponent re-activates before flushEffects
    langSignal.set('kk');

    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
        null
      ),
      book: new FormControl<unknown>('old-book'),
    });
    const store = { select: () => of(ruSynodal), dispatch: jest.fn() };
    const loadingStatusService = { finishInitialLoading: jest.fn() };

    const page = {
      bibleTranslates$: of(items),
      bibleTranslates: [],
      bibleFormGroup: form,
      disableFormEmitChange: false,
      destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
      store,
      loadingStatusService,
      bibleTranslationSelection: service,
    };

    BiblePageComponent.prototype.ngAfterViewInit.call(page);

    expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe(
      'kazakh'
    );
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith(
      BibleActions.selectTranslate({ translate: kkBible })
    );
  });

  it('ignores stale manual store translation on re-activation after A -> B -> A locale bounce', () => {
    const { service, langSignal } = createSelectionService('ru');
    const items = [ruSynodal, enKjv, kkBible].map(toListItem);
    TestBed.flushEffects();

    service.markManualSelection('kjv');
    langSignal.set('kk');
    TestBed.flushEffects();
    langSignal.set('ru');
    TestBed.flushEffects();

    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(
        null
      ),
      book: new FormControl<unknown>('old-book'),
    });
    const store = { select: () => of(enKjv), dispatch: jest.fn() };
    const loadingStatusService = { finishInitialLoading: jest.fn() };

    const page = {
      bibleTranslates$: of(items),
      bibleTranslates: [],
      bibleFormGroup: form,
      disableFormEmitChange: false,
      destroyRef: TestBed.runInInjectionContext(() => inject(DestroyRef)),
      store,
      loadingStatusService,
      bibleTranslationSelection: service,
    };

    BiblePageComponent.prototype.ngAfterViewInit.call(page);

    expect(form.controls.translate.value?.baseEntity.keyForSearch).toBe('rst');
    expect(store.dispatch).toHaveBeenCalledTimes(1);
    expect(store.dispatch).toHaveBeenCalledWith(
      BibleActions.selectTranslate({ translate: ruSynodal })
    );
  });
});
