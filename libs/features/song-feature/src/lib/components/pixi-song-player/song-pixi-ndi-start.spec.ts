import { TestBed } from '@angular/core/testing';
import { Action, createAction, props } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Actions } from '@ngrx/effects';
import { BehaviorSubject, Subject, EMPTY } from 'rxjs';
import { APP_COMMON_ACTIONS, EventData } from '@lyri-cast/common-electron';
import { BridgeService, SettingsService, WindowService, createCastingFlow } from '@lyri-cast/common-browser';

interface State { process: { id: string } | null; opened: { procId: number } | null; }

describe('First Pixi NDI launch', () => {
  it.each([false, true])('starts from one click, including unloaded channels: %s', async delayedSettings => {
    const events = new BehaviorSubject<EventData | null>(null);
    const actions = new Subject<Action>();
    const send = jest.fn();
    const openActiveCastingWindows = jest.fn().mockResolvedValue(undefined);
    let finishInitialization = () => {};
    const initialization = delayedSettings ? new Promise<void>(resolve => {
      finishInitialization = resolve;
    }) : Promise.resolve();
    TestBed.configureTestingModule({ providers: [
      provideMockStore({ initialState: { process: { id: 'first-song' }, opened: null } }),
      { provide: BridgeService, useValue: { queueEvents: events, send } },
      { provide: SettingsService, useValue: {
        init: () => initialization,
        openActiveCastingWindows,
      } },
      { provide: WindowService, useValue: { electronContext: { openWindow: jest.fn() } } },
    ] });
    const open = createAction('[TEST] open');
    const openPage = createAction('[TEST] openPage', props<{ path: string[] }>());
    const start = createAction('[TEST] start', props<{ id: string }>());
    const flow = TestBed.runInInjectionContext(() => createCastingFlow<State>({
      featureName: 'songs-feature/pixi', actionSource: 'TEST',
      openCastingAction: open, openPageAction: openPage, startCastingAction: start,
      pauseCastingAction: createAction('[TEST] pause'), stopCastingAction: createAction('[TEST] stop'),
      slideNavigateAction: createAction('[TEST] navigate'),
      selectCastingProcess: state => state.process, selectOpenedWindow: state => state.opened,
      store: TestBed.inject<MockStore<State>>(MockStore), actions$: new Actions(actions),
      bridge: TestBed.inject(BridgeService), window: TestBed.inject(WindowService),
      settingsSrv: TestBed.inject(SettingsService), getDisplayForCasting: () => EMPTY,
    }));
    const subscriptions = [
      flow.openCasting$.subscribe(action => actions.next(action)),
      flow.onOpenPage$.subscribe(action => actions.next(action)),
      flow.onOpenedPage$.subscribe(action => actions.next(action)),
      flow.startCastingTrigger$.subscribe(),
    ];
    try {
      actions.next(open());
      if (delayedSettings) {
        await Promise.resolve();
        expect(openActiveCastingWindows).not.toHaveBeenCalled();
        finishInitialization();
      }
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      expect(openActiveCastingWindows).toHaveBeenCalledTimes(1);
      const path = openActiveCastingWindows.mock.calls[0][0].featurePath;
      expect(path).toEqual(['songs-feature', 'pixi', 'casting']);
      expect(path.map(encodeURIComponent).join('/')).toBe('songs-feature/pixi/casting');
      expect(send).not.toHaveBeenCalledWith(APP_COMMON_ACTIONS.openPage, expect.anything());
      events.next({ event: APP_COMMON_ACTIONS.openedPage, payload: { state: 'after-view-init', page: 'casting' } });
      expect(send).toHaveBeenCalledWith('start', expect.objectContaining({ id: 'first-song' }));
      expect(openActiveCastingWindows).toHaveBeenCalledTimes(1);
      // Pause keeps the output windows open. Angular may skip navigation to the
      // same URL, so no new openedPage event is supplied in these cycles.
      const store = TestBed.inject<MockStore<State>>(MockStore);
      for (let cycle = 0; cycle < 3; cycle++) {
        send.mockClear();
        actions.next({ type: '[TEST] pause' });
        store.setState({ process: null, opened: { procId: 123 } });
        store.setState({ process: { id: `resume-${cycle}` }, opened: { procId: 123 } });
        actions.next(open());
        for (let tick = 0; tick < 8; tick++) await Promise.resolve();
        expect(send).toHaveBeenCalledWith('start', expect.objectContaining({ id: `resume-${cycle}` }));
      }
      expect(openActiveCastingWindows).toHaveBeenCalledTimes(4);
      const error = jest.spyOn(console, 'error').mockImplementation(() => {});
      try {
        openActiveCastingWindows.mockRejectedValueOnce(new Error('output unavailable'));
        actions.next(open());
        for (let tick = 0; tick < 8; tick++) await Promise.resolve();
        expect(error).toHaveBeenCalled();
        send.mockClear();
        actions.next(open());
        for (let tick = 0; tick < 8; tick++) await Promise.resolve();
        expect(send).toHaveBeenCalledWith('start', expect.objectContaining({ id: 'resume-2' }));
      } finally { error.mockRestore(); }
    } finally { subscriptions.forEach(subscription => subscription.unsubscribe()); }
  });
});
