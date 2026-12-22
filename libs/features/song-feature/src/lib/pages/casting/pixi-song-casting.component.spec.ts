import { Component, forwardRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { provideMockStore } from '@ngrx/store/testing';
import { Subject } from 'rxjs';
import { APP_COMMON_ACTIONS } from '@lyri-cast/common-electron';
import { BridgeService, CastingAppearanceService, DEFAULT_CASTING_APPEARANCE } from '@lyri-cast/common-browser';
import { selectCastingAppearance, selectCastingPaused, selectCastingProcess, selectNavigateState } from '@lyri-cast/song-store';
import { SongBlackoutService } from '../../services/song-blackout.service';
import { PixiSongPlayerComponent } from '../../components/pixi-song-player/pixi-song-player.component';
import { PixiSongCastingComponent } from './pixi-song-casting.component';

jest.mock('pixi.js', () => ({}));

let ready: Promise<void>;
@Component({
  selector: 'lyri-pixi-song-player', standalone: true, template: '',
  providers: [{ provide: PixiSongPlayerComponent, useExisting: forwardRef(() => PlayerStub) }],
  inputs: ['songNumber', 'progress', 'sequenceKey', 'slideIndex', 'text', 'title', 'appearance'],
})
class PlayerStub { initialization = ready; }

describe('Pixi casting readiness', () => {
  it.each([true, false])('waits for the route and renderer (renderer first: %s)', async rendererFirst => {
    let finishRenderer = () => {};
    ready = new Promise<void>(resolve => { finishRenderer = resolve; });
    const events = new Subject<NavigationEnd>();
    const send = jest.fn();
    TestBed.configureTestingModule({
      imports: [PixiSongCastingComponent],
      providers: [provideRouter([]), provideMockStore({ selectors: [
        { selector: selectCastingProcess, value: null },
        { selector: selectNavigateState, value: null },
        { selector: selectCastingPaused, value: true },
        { selector: selectCastingAppearance, value: DEFAULT_CASTING_APPEARANCE },
      ] }),
      { provide: BridgeService, useValue: { windowSrv: { hasElectron: true, electronContext: { send } } } },
      { provide: CastingAppearanceService, useValue: { appearance: signal(DEFAULT_CASTING_APPEARANCE), set: jest.fn() } },
      { provide: SongBlackoutService, useValue: { active: signal(false) } },
      ],
    }).overrideComponent(PixiSongCastingComponent, { set: { imports: [PlayerStub] } });
    const router = TestBed.inject(Router);
    jest.spyOn(router, 'getCurrentNavigation').mockReturnValue({
      id: 1, initialUrl: router.parseUrl('/songs-feature/pixi/casting'),
      extractedUrl: router.parseUrl('/songs-feature/pixi/casting'),
      trigger: 'imperative', extras: {}, previousNavigation: null, abort: () => {},
    });
    jest.spyOn(router, 'events', 'get').mockReturnValue(events);
    const fixture = TestBed.createComponent(PixiSongCastingComponent);
    fixture.detectChanges();
    if (rendererFirst) finishRenderer();
    else events.next(new NavigationEnd(1, '/songs-feature/pixi/casting', '/songs-feature/pixi/casting'));
    await Promise.resolve(); await Promise.resolve();
    expect(send).not.toHaveBeenCalled();
    if (rendererFirst) events.next(new NavigationEnd(1, '/songs-feature/pixi/casting', '/songs-feature/pixi/casting'));
    else finishRenderer();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ event: APP_COMMON_ACTIONS.openedPage, payload: { state: 'after-view-init', page: 'casting' } });
    fixture.destroy();
  });
});
