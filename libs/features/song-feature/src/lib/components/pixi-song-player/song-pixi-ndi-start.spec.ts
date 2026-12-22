import { TestBed } from '@angular/core/testing';
import { Action, createAction, props } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Actions } from '@ngrx/effects';
import { BehaviorSubject, Subject, EMPTY } from 'rxjs';
import { APP_COMMON_ACTIONS, EventData } from '@lyri-cast/common-electron';
import { BridgeService, SettingsService, WindowService, createCastingFlow } from '@lyri-cast/common-browser';

interface State { process: { id: string }; opened: null; }

describe('First Pixi NDI launch', () => {
  it.each([false, true])('starts from one click, including unloaded channels: %s', async delayedSettings => {
    const events = new BehaviorSubject<EventData | null>(null);
    const actions = new Subject<Action>();
    const send = jest.fn();
    const startNdiChannel = jest.fn().mockResolvedValue(true);
    const channel = { id: 'main', role: 'main', enabled: true, targetType: 'ndi' };
    let initialized = !delayedSettings;
    let finishInitialization = () => {};
    const initialization = delayedSettings ? new Promise<void>(resolve => {
      finishInitialization = () => { initialized = true; resolve(); };
    }) : Promise.resolve();
    TestBed.configureTestingModule({ providers: [
      provideMockStore({ initialState: { process: { id: 'first-song' }, opened: null } }),
      { provide: BridgeService, useValue: { queueEvents: events, send } },
      { provide: SettingsService, useValue: {
        init: () => initialization,
        getActiveChannels: () => initialized ? [channel] : [], getChannels: () => initialized ? [channel] : [], startNdiChannel,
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
      flow.onOpenPage$.subscribe(),
      flow.onOpenedPage$.subscribe(action => actions.next(action)),
      flow.startCastingTrigger$.subscribe(),
    ];
    try {
      actions.next(open());
      if (delayedSettings) {
        await Promise.resolve();
        expect(startNdiChannel).not.toHaveBeenCalled();
        finishInitialization();
      }
      await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
      expect(startNdiChannel).toHaveBeenCalledTimes(1);
      const path = startNdiChannel.mock.calls[0][1];
      expect(path).toEqual(['songs-feature', 'pixi', 'casting']);
      expect(path.map(encodeURIComponent).join('/')).toBe('songs-feature/pixi/casting');
      expect(send).toHaveBeenCalledWith(APP_COMMON_ACTIONS.openPage, expect.objectContaining({ path }));
      events.next({ event: APP_COMMON_ACTIONS.openedPage, payload: { state: 'after-view-init', page: 'casting' } });
      expect(send).toHaveBeenCalledWith('start', expect.objectContaining({ id: 'first-song' }));
      expect(startNdiChannel).toHaveBeenCalledTimes(1);
    } finally { subscriptions.forEach(subscription => subscription.unsubscribe()); }
  });
});
