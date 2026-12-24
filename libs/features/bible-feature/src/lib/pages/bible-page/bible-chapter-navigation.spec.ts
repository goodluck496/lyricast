import { TestBed } from '@angular/core/testing';
import { Action, Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Actions } from '@ngrx/effects';
import { Subject } from 'rxjs';
import { BibleActions, BiblePageEffects, bibleInitialState } from '@lyri-cast/bible-store';
import { BibleApiService } from '@lyri-cast/data-access-bible';
import { BridgeService, WindowService } from '@lyri-cast/common-browser';
import { BibleBookShort, BibleBookType, BibleChapter, BibleTranslateShort, BibleVerse, PrevOrNextVerse } from '@lyri-cast/entities';
import { BiblePageComponent } from './bible-page.component';

// Page navigation does not instantiate the form library's Pixi editor.
jest.mock('@lyri-cast/form', () => ({
  DashBoxComponent: class {}, ListBoxComponent: class {},
  DashBoxTemplates: {}, ListBoxTemplates: {},
}));

function verse(chapterId: number, number: number): BibleVerse {
  return { contentType: 'line', bookId: 1, chapterId, number, text: 'Verse', path: ['1', String(chapterId), String(number)] };
}
const book: BibleBookShort = {
  number: 1, title: { full: 'Book', short: 'Book' }, type: BibleBookType.Law,
  chapters: [{ number: 1, title: '1' }, { number: 2, title: '2' }],
};
const translate: BibleTranslateShort = {
  keyForSearch: 'test', title: 'Test', sourceTitle: 'Test', lang: 'en', version: '1', isDefault: true, isClassicBookOrder: true,
};

describe('Bible chapter boundary navigation', () => {
  it.each(['next', 'prev'])('requests the target %s chapter before restarting casting', direction => {
    const targetVerse = direction === 'next' ? verse(2, 1) : verse(1, 31);
    const target: PrevOrNextVerse = { ...targetVerse, chapterChanged: true, bookChanged: false };
    const current = direction === 'next' ? { ...verse(1, 31), next: target } : { ...verse(2, 1), prev: target };
    const store = { dispatch: jest.fn() };
    BiblePageComponent.prototype.onNavigateSlide.call({ store }, direction === 'next' ? 'next' : 'prev', current);
    expect(store.dispatch.mock.calls.map(([action]) => action.type)).toEqual([
      BibleActions.resetVersesRange.type, BibleActions.requestAutoStartCasting.type, BibleActions.changePath.type,
    ]);
    expect(store.dispatch).toHaveBeenLastCalledWith(BibleActions.changePath({ path: target.path }));
  });

  it.each([['1', '2', '1'], ['1', '1', '31']])('loads requested path %s:%s:%s without waiting for its own selectBook event', (...path) => {
    const actions = new Subject<Action>();
    const response = new Subject<BibleChapter[]>();
    const getBookChapters = jest.fn(() => response);
    TestBed.configureTestingModule({ providers: [BiblePageEffects,
      provideMockStore({ initialState: { Bible: {
        ...bibleInitialState, selectedPath: path, books: [book], selectedBook: book, selectedTranslate: translate,
      } } }),
      { provide: Actions, useValue: new Actions(actions) },
      { provide: BibleApiService, useValue: { getBookChapters } },
      { provide: WindowService, useValue: {} },
      { provide: BridgeService, useValue: { queueEvents: new Subject() } },
    ] });
    const store = TestBed.inject(MockStore);
    jest.spyOn(store, 'dispatch').mockImplementation(action => {
      actions.next(typeof action === 'function' ? action() : action);
      return { destroy: () => {} };
    });
    const effects = TestBed.inject(BiblePageEffects);
    const received: Action[] = [];
    const subscription = effects.changePath$.subscribe(action => received.push(action));
    try {
      actions.next(BibleActions.changePath({ path }));
      expect(getBookChapters).toHaveBeenCalledWith(translate, book);
      expect(received).toHaveLength(0);
      const chapterId = Number(path[1]);
      const target = verse(chapterId, Number(path[2]));
      const subsections = [{ heading: '', chapterId, bookId: 1, content: [target] }];
      response.next([{ number: chapterId, title: String(chapterId), bookId: 1, subsections }]);
      expect(received).toEqual([BibleActions.selectChapterSection({ chapterSection: subsections, contentId: path[2] })]);
    } finally { subscription.unsubscribe(); }
  });
});
