import { TestBed } from '@angular/core/testing';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { BibleApiService } from '@lyri-cast/data-access-bible';
import { selectOptionalBibleTranslate } from '@lyri-cast/bible-store';
import { BibleSearchDto, BibleTranslateShort } from '@lyri-cast/entities';
import { BibleSearchService } from './bible-search.service';

function makeTranslate(
  keyForSearch: string,
  lang: string,
  title = keyForSearch
): BibleTranslateShort {
  return {
    keyForSearch,
    title,
    sourceTitle: title,
    lang,
    version: '1',
    isDefault: keyForSearch === 'rst',
    isClassicBookOrder: true,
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
          number: 3,
          text: `${bookShortName}: ${search}`,
          path: ['1', '1', '3'],
        },
      },
    ],
  };
}

describe('BibleSearchService', () => {
  const rst = makeTranslate('rst', 'ru-RU', 'Синодальный');
  const kjv = makeTranslate('kjv', 'en-US', 'King James Version');

  let service: BibleSearchService;
  let mockStore: MockStore;
  let apiSearchMock: jest.Mock;

  beforeEach(() => {
    apiSearchMock = jest.fn();

    TestBed.configureTestingModule({
      providers: [
        BibleSearchService,
        provideMockStore({
          selectors: [
            {
              selector: selectOptionalBibleTranslate,
              value: rst,
            },
          ],
        }),
        {
          provide: BibleApiService,
          useValue: {
            search: apiSearchMock,
          },
        },
      ],
    });

    service = TestBed.inject(BibleSearchService);
    mockStore = TestBed.inject(MockStore);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('clears results and loading state for empty query without calling API', async () => {
    service.isLoading.set(true);

    const result = await firstValueFrom(service.search('', rst));

    expect(result).toEqual({ search: '', sections: [] });
    expect(service.searchResult$.value).toEqual({ search: '', sections: [] });
    expect(service.isLoading()).toBe(false);
    expect(apiSearchMock).not.toHaveBeenCalled();
  });

  it('caches identical query within the same translation key', async () => {
    const rstResult = makeResult('light', 'Быт');
    apiSearchMock.mockReturnValueOnce(of(rstResult));

    const first = await firstValueFrom(service.search('light', rst));
    const second = await firstValueFrom(service.search('light', rst));

    expect(first).toEqual(rstResult);
    expect(second).toEqual(rstResult);
    expect(apiSearchMock).toHaveBeenCalledTimes(1);
    expect(service.isLoading()).toBe(false);
  });

  it('executes a fresh API search when the same query is run for another translation', async () => {
    const rstResult = makeResult('light', 'Быт');
    const kjvResult = makeResult('light', 'Gen');
    apiSearchMock
      .mockReturnValueOnce(of(rstResult))
      .mockReturnValueOnce(of(kjvResult));

    await firstValueFrom(service.search('light', rst));
    const switched = await firstValueFrom(service.search('light', kjv));

    expect(apiSearchMock).toHaveBeenCalledTimes(2);
    expect(apiSearchMock).toHaveBeenNthCalledWith(1, rst, { query: 'light' });
    expect(apiSearchMock).toHaveBeenNthCalledWith(2, kjv, { query: 'light' });
    expect(switched).toEqual(kjvResult);
    expect(service.searchResult$.value).toEqual(kjvResult);
  });

  it('uses actual store translation key and repeats search when store translation changes', () => {
    const rstSubject = new Subject<BibleSearchDto>();
    const kjvSubject = new Subject<BibleSearchDto>();
    const rstResult = makeResult('grace', 'Ин');
    const kjvResult = makeResult('grace', 'John');

    apiSearchMock.mockImplementation((translate: BibleTranslateShort) =>
      translate.keyForSearch === 'rst'
        ? rstSubject.asObservable()
        : kjvSubject.asObservable()
    );

    const received: BibleSearchDto[] = [];
    const sub = service.search('grace', null).subscribe((v) => received.push(v));

    expect(apiSearchMock).toHaveBeenCalledTimes(1);
    expect(apiSearchMock).toHaveBeenLastCalledWith(rst, { query: 'grace' });
    expect(service.isLoading()).toBe(true);
    expect(rstSubject.observed).toBe(true);

    // Switch store translation while first request is still in-flight
    mockStore.overrideSelector(selectOptionalBibleTranslate, kjv);
    mockStore.refreshState();

    expect(rstSubject.observed).toBe(false);
    expect(kjvSubject.observed).toBe(true);
    expect(apiSearchMock).toHaveBeenCalledTimes(2);
    expect(apiSearchMock).toHaveBeenLastCalledWith(kjv, { query: 'grace' });
    expect(service.isLoading()).toBe(true);

    // Late emission on stale subject must not affect state
    rstSubject.next(rstResult);
    expect(service.searchResult$.value.sections).toEqual([]);

    kjvSubject.next(kjvResult);
    kjvSubject.complete();

    expect(received).toEqual([kjvResult]);
    expect(service.searchResult$.value).toEqual(kjvResult);
    expect(service.isLoading()).toBe(false);

    sub.unsubscribe();
  });

  it('handles API errors safely without breaking retries for the same query', async () => {
    const kjvResult = makeResult('peace', 'John');
    apiSearchMock
      .mockReturnValueOnce(throwError(() => new Error('network error')))
      .mockReturnValueOnce(of(kjvResult));

    const failed = await firstValueFrom(service.search('peace', kjv));

    expect(failed).toEqual({ search: 'peace', sections: [] });
    expect(service.searchResult$.value).toEqual({ search: 'peace', sections: [] });
    expect(service.isLoading()).toBe(false);

    // Retry for same query + translate must hit API again (failed request is not cached)
    const retried = await firstValueFrom(service.search('peace', kjv));
    expect(apiSearchMock).toHaveBeenCalledTimes(2);
    expect(retried).toEqual(kjvResult);
    expect(service.searchResult$.value).toEqual(kjvResult);
  });
});
