import { inject, Injectable, signal } from '@angular/core';
import {
  BehaviorSubject,
  catchError,
  distinctUntilChanged,
  finalize,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { BibleSearchDto, BibleTranslateShort } from '@lyri-cast/entities';
import { BibleApiService } from '@lyri-cast/data-access-bible';

import { Store } from '@ngrx/store';
import { selectOptionalBibleTranslate } from '@lyri-cast/bible-store';
import { filterEmpty } from '@lyri-cast/common';

@Injectable()
export class BibleSearchService {
  apiSrv = inject(BibleApiService);

  store = inject(Store);

  isLoading = signal(false);

  searchResult$ = new BehaviorSubject<BibleSearchDto>({
    search: '',
    sections: [],
  });

  private lastResolvedSearchKey: string | null = null;
  private activeRequestId = 0;

  private buildSearchKey(translateKey: string, query: string): string {
    return `${translateKey}::${query}`;
  }

  public search(query: string, translate?: BibleTranslateShort | null) {
    if (!query.length) {
      this.activeRequestId += 1;
      this.lastResolvedSearchKey = null;
      this.isLoading.set(false);
      const data: BibleSearchDto = { search: '', sections: [] };

      this.searchResult$.next(data);
      return of(data);
    }

    const translate$ = translate
      ? of(translate)
      : this.store.select(selectOptionalBibleTranslate);

    return translate$.pipe(
      filterEmpty(),
      distinctUntilChanged(
        (prev, curr) => prev.keyForSearch === curr.keyForSearch
      ),
      switchMap((resolvedTranslate) => {
        const searchKey = this.buildSearchKey(
          resolvedTranslate.keyForSearch,
          query
        );

        if (this.lastResolvedSearchKey === searchKey) {
          this.isLoading.set(false);
          return of(this.searchResult$.value);
        }

        const requestId = ++this.activeRequestId;
        this.isLoading.set(true);

        return this.apiSrv
          .search(resolvedTranslate, {
            query,
          })
          .pipe(
            tap((v) => {
              if (this.activeRequestId !== requestId) {
                return;
              }
              this.lastResolvedSearchKey = searchKey;
              this.searchResult$.next(v);
              this.isLoading.set(false);
            }),
            catchError(() => {
              const emptyResult: BibleSearchDto = {
                search: query,
                sections: [],
              };
              if (this.activeRequestId === requestId) {
                this.lastResolvedSearchKey = null;
                this.searchResult$.next(emptyResult);
                this.isLoading.set(false);
              }
              return of(emptyResult);
            }),
            finalize(() => {
              if (this.activeRequestId === requestId) {
                this.isLoading.set(false);
              }
            })
          );
      })
    );
  }
}
