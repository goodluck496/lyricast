import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Actions } from '@ngrx/effects';
import { Action, Store } from '@ngrx/store';
import { BehaviorSubject, Subject } from 'rxjs';
import { AppWindowTypes } from '@lyri-cast/common-electron';
import { BridgeService } from '../services/bridge.service';
import { Pages } from '../pages.types';
import { AppEffects } from './app.effects';
import { AppActions } from './app.store';

it('replaces output role query parameters when switching to Bible and back', () => {
  const actions = new Subject<Action>();
  const navigate = jest.fn().mockResolvedValue(false);
  TestBed.configureTestingModule({ providers: [
    AppEffects,
    { provide: Actions, useValue: new Actions(actions) },
    { provide: Router, useValue: { navigate } },
    { provide: Store, useValue: { dispatch: jest.fn() } },
    { provide: BridgeService, useValue: { windowType: AppWindowTypes.CASTING,
      queueEvents: new BehaviorSubject(null), send: jest.fn() } },
  ] });
  const subscription = TestBed.inject(AppEffects).openPage$.subscribe();
  try {
    const path = [Pages.BIBLE_FEATURE, Pages.CASTING];
    actions.next(AppActions.openPage({ path, queryParams: { channelId: 'stage', role: 'secondary_bible' } }));
    expect(navigate).toHaveBeenLastCalledWith(path, expect.objectContaining({
      queryParamsHandling: 'replace', queryParams: { channelId: 'stage', role: 'secondary_bible' },
    }));
    actions.next(AppActions.openPage({ path, queryParams: { channelId: 'stage' } }));
    expect(navigate).toHaveBeenLastCalledWith(path, expect.objectContaining({
      queryParamsHandling: 'replace', queryParams: { channelId: 'stage' },
    }));
  } finally { subscription.unsubscribe(); }
});
