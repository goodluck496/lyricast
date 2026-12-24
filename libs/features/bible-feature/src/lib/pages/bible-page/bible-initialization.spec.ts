import { DestroyRef, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { of } from 'rxjs';
import { BibleActions } from '@lyri-cast/bible-store';
import { BibleTranslateShort } from '@lyri-cast/entities';
import { IUiLyriListItem } from '@lyri-cast/form';
import { BiblePageComponent } from './bible-page.component';

jest.mock('@lyri-cast/form', () => ({
  DashBoxComponent: class {}, ListBoxComponent: class {},
  DashBoxTemplates: {}, ListBoxTemplates: {},
}));

describe('Bible initialization after opening songs first', () => {
  it.each([true, false])('loads the initial translation with form synchronization guard = %s', disabled => {
    const translate: BibleTranslateShort = {
      keyForSearch: 'synodal', title: 'Синодальный', sourceTitle: 'Синодальный',
      lang: 'ru', version: '1', isDefault: true, isClassicBookOrder: true,
    };
    const item: IUiLyriListItem<BibleTranslateShort> = {
      title: translate.title, searchKey: translate.keyForSearch, baseEntity: translate,
    };
    const form = new FormGroup({
      translate: new FormControl<IUiLyriListItem<BibleTranslateShort> | null>(null),
      book: new FormControl(null),
    });
    const store = { select: () => of(null), dispatch: jest.fn() };
    // Reproduce the window where path synchronization suppresses form events.
    form.controls.translate.valueChanges.subscribe(value => {
      if (!disabled && value) store.dispatch(BibleActions.selectTranslate({ translate: value.baseEntity }));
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
    expect(store.dispatch).toHaveBeenCalledWith(BibleActions.selectTranslate({ translate }));
  });
});
