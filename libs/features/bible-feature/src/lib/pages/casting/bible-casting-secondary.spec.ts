import { ChangeDetectorRef, ElementRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { DomSanitizer } from '@angular/platform-browser';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import { BibleBookType, BibleVerseForCasting } from '@lyri-cast/entities';
import { BridgeService, CastingAppearanceService, DEFAULT_CASTING_APPEARANCE, SettingsService } from '@lyri-cast/common-browser';
import { BibleActions, BibleReducers, bibleInitialState, BibleStartCastingPayload,
  selectCastingAppearance, selectCastingPaused, selectCastingProcess,
  selectCastingProcessNavigate, selectSecondaryTranslationSettings } from '@lyri-cast/bible-store';
import { BibleCastingComponent } from './bible-casting.component';

const verse: BibleVerseForCasting = {
  number: 1, bookId: 1, chapterId: 1, contentType: 'line', path: ['1','1','1'],
  text: ['Current'], bookTitle: { short: 'Gen', full: 'Genesis' },
};
const payload: BibleStartCastingPayload = {
  book: { number: 1, title: verse.bookTitle, chapters: [], type: BibleBookType.Law },
  chapter: { number: 1, title: 'Chapter 1' }, content: [verse], fromIndex: 1,
  secondaryContent: {
    translate: { keyForSearch: 'second', title: 'Second', sourceTitle: 'Second', lang: 'en',
      version: '1', isDefault: false, isClassicBookOrder: true },
    content: [{ ...verse, text: ['Secondary'] }],
  },
};

describe('Bible secondary casting', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      provideMockStore({ selectors: [
        { selector: selectCastingPaused, value: false },
        { selector: selectCastingProcess, value: null },
        { selector: selectCastingProcessNavigate, value: null },
        { selector: selectCastingAppearance, value: DEFAULT_CASTING_APPEARANCE },
        { selector: selectSecondaryTranslationSettings, value: bibleInitialState.secondaryTranslationSettings },
      ] }),
      { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
      { provide: BridgeService, useValue: { windowSrv: { hasElectron: false } } },
      { provide: SettingsService, useValue: { getActiveChannels: () => [{ role: 'secondary_bible' }] } },
      { provide: CastingAppearanceService, useValue: { appearanceFor: () => signal(DEFAULT_CASTING_APPEARANCE), set: jest.fn() } },
      { provide: ChangeDetectorRef, useValue: { detectChanges: jest.fn(), markForCheck: jest.fn() } },
      { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
      { provide: DomSanitizer, useValue: { bypassSecurityTrustHtml: (value: string) => value } },
    ] });
  });

  it('reapplies received content when enabling, and honors split despite a dedicated channel', () => {
    const component = TestBed.runInInjectionContext(() => new BibleCastingComponent());
    component.ngOnInit();
    component.startCastingHandler(payload);
    expect(component.secondaryContents()).toEqual([]);
    const store = TestBed.inject(MockStore);
    store.overrideSelector(selectSecondaryTranslationSettings, {
      ...bibleInitialState.secondaryTranslationSettings, enabled: true, opacityPercent: 45,
    });
    store.refreshState();
    expect(component.secondaryLine()).toBe('Secondary');
    expect(component.secondaryOpacity()).toBe(0.45);
    expect(component.hasSecondaryContent()).toBe(true);
    component.secondaryDestination.set('dedicated');
    expect(component.hasSecondaryContent()).toBe(false);
    component.secondaryDestination.set('split');
    component.isSecondaryOnly.set(true);
    expect(component.hasSecondaryContent()).toBe(false);
    expect(component.displayedLine()).toBe('Secondary');
    component.navigateCastingHandler({ currentContent: { ...verse, number: 2, text: ['Current 2'] }, nextIndex: 2,
      secondaryContent: payload.secondaryContent ? { ...payload.secondaryContent,
        content: [{ ...verse, number: 2, text: ['Secondary 2'] }] } : undefined });
    expect(component.displayedLine()).toBe('Secondary 2');
    component.secondaryContents.set([]);
    expect(component.displayedLine()).toBe('');
  });

  it('clamps opacity and preserves it when changing other settings', () => {
    const high = BibleReducers(bibleInitialState, BibleActions.updateSecondaryTranslationSettings({ opacityPercent: 120 }));
    expect(high.secondaryTranslationSettings.opacityPercent).toBe(100);
    const low = BibleReducers(high, BibleActions.updateSecondaryTranslationSettings({ opacityPercent: -20 }));
    expect(low.secondaryTranslationSettings.opacityPercent).toBe(0);
    const disabled = BibleReducers(low, BibleActions.updateSecondaryTranslationSettings({ enabled: false }));
    expect(disabled.secondaryTranslationSettings.opacityPercent).toBe(0);
  });
});
