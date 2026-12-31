import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideStore } from '@ngrx/store';
import { Actions } from '@ngrx/effects';
import { BehaviorSubject, EMPTY } from 'rxjs';
import { BridgeService, I18nService, WindowService } from '@lyri-cast/common-browser';
import { EventData } from '@lyri-cast/common-electron';
import { SongForCastingEffects, SongPageReducers, SongActionsEnum } from '@lyri-cast/song-store';
import { BibleCastingPageEffects, BibleReducers } from '@lyri-cast/bible-store';
import { StageDisplayComponent } from './stage-display.component';

describe('Stage output bridge (physical and NDI use the same route)', () => {
  it('receives song slides and navigation without visiting a song casting page', () => {
    const events = new BehaviorSubject<EventData | null>(null);
    TestBed.configureTestingModule({ providers: [
      provideStore({ Song: SongPageReducers, Bible: BibleReducers }),
      SongForCastingEffects, BibleCastingPageEffects,
      { provide: Actions, useValue: new Actions(EMPTY) },
      { provide: BridgeService, useValue: { queueEvents: events } },
      { provide: Router, useValue: { url: '/stage-display?channelId=stage' } },
      { provide: WindowService, useValue: {} },
      { provide: I18nService, useValue: { t: (key: string) => key } },
      { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
    ] });
    TestBed.inject(SongForCastingEffects);
    TestBed.inject(BibleCastingPageEffects);
    const stage = TestBed.runInInjectionContext(() => new StageDisplayComponent());
    stage.ngOnInit();
    try {
      events.next({ event: SongActionsEnum.startCasting, payload: {
        song: { title: 'Test presentation' }, fromIndex: 0,
        lyrics: [{ lines: [{ text: 'Slide A' }] }, { lines: [{ text: 'Slide B' }] }],
      } });
      expect(stage.currentText()).toEqual(['Slide A']);
      expect(stage.nextText()).toEqual(['Slide B']);
      events.next({ event: SongActionsEnum.slideNavigate, payload: { index: 1 } });
      expect(stage.currentText()).toEqual(['Slide B']);
      events.next({ event: SongActionsEnum.pauseCasting, payload: {} });
      expect(stage.currentText()).toEqual([]);

      events.next({ event: 'startCasting', payload: {
        book: { title: { full: 'Test book' } }, chapter: { number: 1 },
        content: [{ number: 1, text: ['Passage A'] }, { number: 2, text: ['Passage B'] }],
      } });
      expect(stage.contentType()).toBe('bible');
      expect(stage.currentText()).toEqual(['Passage A']);
      expect(stage.nextText()).toEqual(['Passage B']);
    } finally { stage.ngOnDestroy(); }
  });
});
