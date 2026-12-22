import { inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { provideMockStore } from '@ngrx/store/testing';
import { Subject } from 'rxjs';
import { EventData } from '@lyri-cast/common-electron';
import { BridgeProcessForEffectsDecorator, BridgeService, SONG_RENDERER_CONFIG } from '@lyri-cast/common-browser';

class Receiver {
  store = inject(Store);
  bridge = inject(BridgeService);
}

describe('Pixi song casting bridge isolation', () => {
  it('resolves the route from DI and ignores retained subscriptions on other renderers', () => {
    const events = new Subject<EventData>();
    const router = { url: '/songs-feature/casting' };
    TestBed.configureTestingModule({ providers: [
      provideMockStore(), { provide: Router, useValue: router },
      { provide: BridgeService, useValue: { queueEvents: events } },
      { provide: SONG_RENDERER_CONFIG, useValue: { pixi: true, castingFeaturePath: 'songs-feature/pixi' } },
    ] });
    const Wrapped = BridgeProcessForEffectsDecorator({ test: () => ({ type: 'received' }) },
      () => `${inject(SONG_RENDERER_CONFIG).castingFeaturePath}/casting`)(Receiver);
    const store = TestBed.inject(Store);
    const dispatch = jest.spyOn(store, 'dispatch');
    TestBed.runInInjectionContext(() => new Wrapped());
    events.next({ event: 'test', payload: {} });
    expect(dispatch).not.toHaveBeenCalled();
    router.url = '/songs-feature/pixi/casting';
    events.next({ event: 'test', payload: {} });
    expect(dispatch).toHaveBeenCalledTimes(1);
    router.url = '/bible-feature/casting';
    events.next({ event: 'test', payload: {} });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });
});
