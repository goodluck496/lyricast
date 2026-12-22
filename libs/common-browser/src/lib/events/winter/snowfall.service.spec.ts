import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UserSettingsService } from '../../services/user-settings.service';
import { WindowService } from '../../services/window.service';
import * as snowModule from './snow';
import { SnowfallController, SnowfallOptions } from './snow';
import { resolveRouteProfile, SnowfallManager } from './snowfall.service';

interface MockSnowfallController extends SnowfallController {
  stop: jest.Mock<void, []>;
  resume: jest.Mock<void, []>;
  isRunning: jest.Mock<boolean, []>;
  setScale: jest.Mock<void, [number]>;
  destroy: jest.Mock<void, []>;
  getScale: () => number;
}

function createMockController(initialOptions: SnowfallOptions): MockSnowfallController {
  let running = !(initialOptions.shouldDisable?.() ?? false);
  let scale = initialOptions.sizeScale ?? 1;

  return {
    stop: jest.fn(() => {
      running = false;
    }),
    resume: jest.fn(() => {
      if (initialOptions.shouldDisable?.()) {
        return;
      }
      running = true;
    }),
    isRunning: jest.fn(() => running),
    setScale: jest.fn((nextScale: number) => {
      scale = nextScale;
    }),
    destroy: jest.fn(() => {
      running = false;
    }),
    getScale: () => scale,
  };
}

describe('resolveRouteProfile', () => {
  it('disables snowfall on bible casting and sets 2.6 scale on songs/free-slider casting', () => {
    expect(resolveRouteProfile('/bible-feature/casting')).toEqual({
      disabled: true,
      sizeScale: 1,
    });
    expect(resolveRouteProfile('/songs-feature/casting')).toEqual({
      disabled: false,
      sizeScale: 2.6,
    });
    expect(resolveRouteProfile('/free-slider-feature/casting')).toEqual({
      disabled: false,
      sizeScale: 2.6,
    });
    expect(resolveRouteProfile('/free-slider-feature/slide/42')).toEqual({
      disabled: false,
      sizeScale: 1,
    });
    expect(resolveRouteProfile('/main')).toEqual({
      disabled: false,
      sizeScale: 1,
    });
    expect(resolveRouteProfile('/')).toEqual({
      disabled: false,
      sizeScale: 1,
    });
  });

  it('doubles Pixi casting flakes without changing the operator page', () => {
    expect(resolveRouteProfile('/songs-feature/pixi/casting?channelId=main')).toEqual({ disabled: false, sizeScale: 2 });
    expect(resolveRouteProfile('/main/songs-feature/pixi/songs')).toEqual({ disabled: false, sizeScale: 1 });
  });

  it('strips query and hash before parsing route segments', () => {
    expect(
      resolveRouteProfile(
        '/free-slider-feature/slide/42?redirect=/free-slider-feature/casting#casting',
      ),
    ).toEqual({
      disabled: false,
      sizeScale: 1,
    });

    expect(
      resolveRouteProfile(
        '/songs-feature/casting?from=/bible-feature/casting#bible-feature',
      ),
    ).toEqual({
      disabled: false,
      sizeScale: 2.6,
    });

    expect(
      resolveRouteProfile('/free-slider-feature/casting?slide=3#preview'),
    ).toEqual({
      disabled: false,
      sizeScale: 2.6,
    });

    expect(
      resolveRouteProfile('/bible-feature/casting?book=1#verse-2'),
    ).toEqual({
      disabled: true,
      sizeScale: 1,
    });

    expect(
      resolveRouteProfile(
        'http://localhost:4200/songs-feature/casting?ref=/bible-feature/casting#hash',
      ),
    ).toEqual({
      disabled: false,
      sizeScale: 2.6,
    });
  });
});

describe('SnowfallManager', () => {
  let setupSpy: jest.SpyInstance<SnowfallController, [SnowfallOptions?]>;
  let controllers: MockSnowfallController[];
  let capturedOptions: SnowfallOptions[];
  let runOutsideCalls: number;
  let ngZone: NgZone;
  let activeManagers: SnowfallManager[];

  function createManager(initialPath = '/main'): SnowfallManager {
    window.history.pushState({}, '', initialPath);
    const manager = new SnowfallManager(ngZone);
    activeManagers.push(manager);
    return manager;
  }

  beforeEach(() => {
    localStorage.clear();
    window.history.pushState({}, '', '/main');
    controllers = [];
    capturedOptions = [];
    runOutsideCalls = 0;
    activeManagers = [];

    ngZone = new NgZone({ enableLongStackTrace: false });
    jest
      .spyOn(ngZone, 'runOutsideAngular')
      .mockImplementation(<T,>(fn: (...args: unknown[]) => T): T => {
        runOutsideCalls += 1;
        return fn();
      });

    setupSpy = jest
      .spyOn(snowModule, 'setupSnowfall')
      .mockImplementation((options: SnowfallOptions = {}) => {
        capturedOptions.push(options);
        const controller = createMockController(options);
        controllers.push(controller);
        return controller;
      });
  });

  afterEach(() => {
    for (const manager of activeManagers) {
      manager.ngOnDestroy();
    }
    jest.restoreAllMocks();
    localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('does not pass deprecated showDurationMs or periodMs to setupSnowfall', () => {
    const manager = createManager('/main');
    manager.setEnabled(true);

    expect(setupSpy).toHaveBeenCalledTimes(1);
    expect(capturedOptions[0]).toBeDefined();
    expect('showDurationMs' in capturedOptions[0]).toBe(false);
    expect('periodMs' in capturedOptions[0]).toBe(false);
    expect(capturedOptions[0].sizeScale).toBe(1);
  });

  it('initializes route profile from window.location.pathname on direct casting URL open', () => {
    localStorage.setItem('lyricast.snow', 'on');

    const songsManager = createManager('/songs-feature/casting?mode=live#top');
    songsManager.ensureRunning();
    expect(setupSpy).toHaveBeenCalledTimes(1);
    expect(capturedOptions[0].sizeScale).toBe(2.6);
    expect(controllers[0].isRunning()).toBe(true);

    const freeSlideManager = createManager('/free-slider-feature/casting');
    freeSlideManager.ensureRunning();
    expect(setupSpy).toHaveBeenCalledTimes(2);
    expect(capturedOptions[1].sizeScale).toBe(2.6);
    expect(controllers[1].isRunning()).toBe(true);

    const bibleManager = createManager('/bible-feature/casting');
    bibleManager.ensureRunning();
    expect(setupSpy).toHaveBeenCalledTimes(2);
    expect(bibleManager.getRouteProfile().disabled).toBe(true);
  });

  it.each([
    { route: '/main', enabled: false, paused: false, expectedRunning: false, expectedScale: 1 },
    { route: '/main', enabled: false, paused: true, expectedRunning: false, expectedScale: 1 },
    { route: '/main', enabled: true, paused: false, expectedRunning: true, expectedScale: 1 },
    { route: '/main', enabled: true, paused: true, expectedRunning: false, expectedScale: 1 },
    { route: '/bible-feature/casting', enabled: false, paused: false, expectedRunning: false, expectedScale: 1 },
    { route: '/bible-feature/casting', enabled: false, paused: true, expectedRunning: false, expectedScale: 1 },
    { route: '/bible-feature/casting', enabled: true, paused: false, expectedRunning: false, expectedScale: 1 },
    { route: '/bible-feature/casting', enabled: true, paused: true, expectedRunning: false, expectedScale: 1 },
    { route: '/songs-feature/casting', enabled: true, paused: false, expectedRunning: true, expectedScale: 2.6 },
    { route: '/free-slider-feature/casting', enabled: true, paused: false, expectedRunning: true, expectedScale: 2.6 },
    { route: '/free-slider-feature/slide/7', enabled: true, paused: false, expectedRunning: true, expectedScale: 1 },
  ])(
    'enforces matrix route=$route enabled=$enabled paused=$paused => running=$expectedRunning scale=$expectedScale',
    ({ route, enabled, paused, expectedRunning, expectedScale }) => {
      const manager = createManager(route);
      manager.setCastingPaused(paused);
      manager.setEnabled(enabled);

      const isRunning = controllers[0]?.isRunning() ?? false;
      expect(isRunning).toBe(expectedRunning);
      expect(manager.getRouteProfile().sizeScale).toBe(expectedScale);
      if (expectedRunning) {
        expect(controllers[0].getScale()).toBe(expectedScale);
      }
    },
  );

  it('handles route transition Bible casting -> Free Slide casting -> Free Slide editor with live setScale', () => {
    const manager = createManager('/bible-feature/casting');
    manager.setEnabled(true);

    expect(setupSpy).not.toHaveBeenCalled();

    manager.updateRoute('/free-slider-feature/casting?slide=1#view');
    expect(setupSpy).toHaveBeenCalledTimes(1);
    expect(capturedOptions[0].sizeScale).toBe(2.6);
    expect(controllers[0].isRunning()).toBe(true);

    manager.updateRoute('/free-slider-feature/slide/15?from=/free-slider-feature/casting');
    expect(controllers[0].setScale).toHaveBeenCalledWith(1);
    expect(controllers[0].getScale()).toBe(1);
    expect(controllers[0].isRunning()).toBe(true);

    manager.updateRoute('/bible-feature/casting#v1');
    expect(controllers[0].stop).toHaveBeenCalled();
    expect(controllers[0].isRunning()).toBe(false);

    manager.updateRoute('/songs-feature/casting');
    expect(controllers[0].setScale).toHaveBeenCalledWith(2.6);
    expect(controllers[0].resume).toHaveBeenCalled();
    expect(controllers[0].isRunning()).toBe(true);
  });

  it('handles permutation: pause -> initial settings load -> unpause', () => {
    const manager = createManager('/songs-feature/casting');

    manager.setCastingPaused(true);
    manager.applyInitialEnabled(true);

    expect(manager.isEnabled()).toBe(true);
    expect(setupSpy).not.toHaveBeenCalled();

    manager.setCastingPaused(false);
    expect(setupSpy).toHaveBeenCalledTimes(1);
    expect(controllers[0].isRunning()).toBe(true);
    expect(controllers[0].getScale()).toBe(2.6);
  });

  it('handles permutation: hide (pause) -> disable -> unhide (return)', () => {
    const manager = createManager('/songs-feature/casting');
    manager.setEnabled(true);
    expect(controllers[0].isRunning()).toBe(true);

    manager.setCastingPaused(true);
    expect(controllers[0].isRunning()).toBe(false);

    manager.setEnabled(false);
    expect(controllers[0].isRunning()).toBe(false);

    manager.setCastingPaused(false);
    expect(controllers[0].isRunning()).toBe(false);
    expect(controllers[0].resume).not.toHaveBeenCalled();
  });

  it('does not roll back newer user toggle when late applyInitialEnabled arrives and does not write localStorage on initial/external apply', () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');
    const manager = createManager('/main');

    manager.applyInitialEnabled(true);
    expect(manager.isEnabled()).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(controllers[0].isRunning()).toBe(true);

    manager.setEnabled(false);
    expect(setItemSpy).toHaveBeenCalledWith('lyricast.snow', 'off');
    expect(controllers[0].isRunning()).toBe(false);

    setItemSpy.mockClear();
    manager.applyInitialEnabled(true);
    expect(manager.isEnabled()).toBe(false);
    expect(controllers[0].isRunning()).toBe(false);
    expect(setItemSpy).not.toHaveBeenCalled();

    manager.applyExternalEnabled(true);
    expect(manager.isEnabled()).toBe(true);
    expect(controllers[0].isRunning()).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalled();
  });

  it('synchronizes via window storage events (on, off, newValue=null, key=null, unrelated key) and detaches listener in ngOnDestroy', () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');
    const manager = createManager('/main');

    // Unrelated key is ignored
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'lyricast.theme', newValue: 'dark' }),
    );
    expect(manager.isEnabled()).toBe(false);
    expect(setupSpy).not.toHaveBeenCalled();

    // Enable from another window
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'lyricast.snow', newValue: 'on' }),
    );
    expect(manager.isEnabled()).toBe(true);
    expect(controllers[0].isRunning()).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalled();

    // Key removed (newValue === null) -> disable
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'lyricast.snow', newValue: null }),
    );
    expect(manager.isEnabled()).toBe(false);
    expect(controllers[0].isRunning()).toBe(false);

    // Re-enable then localStorage.clear() (key === null) -> disable
    window.dispatchEvent(
      new StorageEvent('storage', { key: 'lyricast.snow', newValue: 'on' }),
    );
    expect(manager.isEnabled()).toBe(true);
    expect(controllers[0].isRunning()).toBe(true);

    window.dispatchEvent(
      new StorageEvent('storage', { key: null, newValue: null }),
    );
    expect(manager.isEnabled()).toBe(false);
    expect(controllers[0].isRunning()).toBe(false);

    // After ngOnDestroy, storage events are ignored and controller is destroyed
    manager.ngOnDestroy();
    expect(controllers[0].destroy).toHaveBeenCalledTimes(1);

    window.dispatchEvent(
      new StorageEvent('storage', { key: 'lyricast.snow', newValue: 'on' }),
    );
    expect(manager.isEnabled()).toBe(false);
  });

  it('runs storage subscription, setupSnowfall, and resume outside NgZone', () => {
    const manager = createManager('/main');
    // Constructor attached storage listener inside runOutsideAngular
    expect(runOutsideCalls).toBe(1);

    manager.setEnabled(true);
    // setupSnowfall ran inside runOutsideAngular
    expect(runOutsideCalls).toBe(2);

    manager.setEnabled(false);
    expect(runOutsideCalls).toBe(2);

    manager.setEnabled(true);
    // controller.resume() ran inside runOutsideAngular
    expect(runOutsideCalls).toBe(3);
  });

  it('continues working when localStorage throws errors', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage unavailable');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    const manager = createManager('/main');
    expect(manager.isEnabled()).toBe(false);

    expect(() => manager.setEnabled(true)).not.toThrow();
    expect(manager.isEnabled()).toBe(true);
    expect(controllers[0].isRunning()).toBe(true);
  });
});

describe('UserSettingsService.loadAndApplyAppearance', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
  });

  it('returns snowEnabled without writing lyricast.snow to localStorage', async () => {
    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem');
    localStorage.setItem('lyricast.snow', 'off');
    setItemSpy.mockClear();

    TestBed.configureTestingModule({
      providers: [
        UserSettingsService,
        {
          provide: WindowService,
          useValue: {
            electronContext: {
              loadUserSettings: jest.fn().mockResolvedValue({
                theme: 'dark',
                snowEnabled: true,
              }),
              saveUserSettings: jest.fn(),
            },
          },
        },
      ],
    });

    const service = TestBed.inject(UserSettingsService);
    const result = await service.loadAndApplyAppearance();

    expect(result?.snowEnabled).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalledWith('lyricast.snow', expect.anything());
    expect(localStorage.getItem('lyricast.snow')).toBe('off');
  });
});
