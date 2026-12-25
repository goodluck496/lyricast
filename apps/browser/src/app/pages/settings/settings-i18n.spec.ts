import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, RouteReuseStrategy } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { Store } from '@ngrx/store';
import { ConfirmationService } from 'primeng/api';
import { of, Subject } from 'rxjs';
import {
  AmbientBackgroundManager,
  AppUpdateService,
  AuthStorageService,
  BridgeService,
  I18nService,
  LoadingStatusService,
  MainComponentService,
  OnboardingHelpService,
  SettingsService,
  TranslatePipe,
  UserSettingsService,
  WindowService,
} from '@lyri-cast/common-browser';
import { BASE_API_TOKEN } from '@lyri-cast/common';
import { IconsService } from '@lyri-cast/svg-icons';
import { BibleApiService } from '@lyri-cast/data-access-bible';
import { SongsApiService } from '@lyri-cast/data-access-songs';
import { TourService } from 'ngx-ui-tour-primeng';
import { SnowfallManager } from '../../../services/common/snowfall.service';
import { SettingsComponent } from './settings.component';
import { MainComponent } from '../main/main.component';
import { AppComponent } from '../../app.component';
import { WindowChromeService } from '../../window-chrome.service';
import { StartupReadinessService } from '../../startup/startup-readiness.service';

describe('Shell and Settings i18n reactivity (LC-64)', () => {
  const newSongsEnabled = signal(false);
  const songsPagePath = signal<string[]>(['/main', 'songs-feature', 'songs']);
  const saveLanguage = jest.fn(() => Promise.resolve());

  const userSettingsMock = {
    newSongsEnabled: newSongsEnabled.asReadonly(),
    songsPagePath: songsPagePath.asReadonly(),
    setNewSongsEnabled: jest.fn((value: boolean) => {
      newSongsEnabled.set(value);
      songsPagePath.set(
        value
          ? ['/main', 'songs-feature', 'songs-v2']
          : ['/main', 'songs-feature', 'songs']
      );
    }),
    loadAndApplyAppearance: jest.fn(() => Promise.resolve(null)),
    saveAppearanceSnapshot: jest.fn(() => Promise.resolve()),
    saveLanguage,
  };

  const settingsSrvMock = {
    displays: [],
    init: jest.fn(),
    getChannels: jest.fn(() => []),
    getEmulationMode: jest.fn(() => false),
    getChannelsObservable: jest.fn(() => of([])),
    getEmulationModeObservable: jest.fn(() => of(false)),
    getDisplayForCasting: jest.fn(() => of(null)),
  };
  settingsSrvMock.init.mockResolvedValue(settingsSrvMock);

  const windowSrvMock = {
    hasElectron: false,
    electronContext: {
      getAppVersion: jest.fn(() => Promise.resolve('1.0.0')),
      onAppUpdateStatus: jest.fn(),
      getWindowType: jest.fn(() => Promise.resolve('main')),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    newSongsEnabled.set(false);
    songsPagePath.set(['/main', 'songs-feature', 'songs']);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('keeps activeTab=5 in SettingsComponent when switching across all 4 languages and updates labels immediately', async () => {
    await TestBed.configureTestingModule({
      imports: [SettingsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: UserSettingsService, useValue: userSettingsMock },
        { provide: SettingsService, useValue: settingsSrvMock },
        { provide: WindowService, useValue: windowSrvMock },
        {
          provide: SnowfallManager,
          useValue: {
            isEnabled: () => false,
            applyInitialEnabled: jest.fn(),
            setEnabled: jest.fn(),
            ensureRunning: jest.fn(),
          },
        },
        {
          provide: AmbientBackgroundManager,
          useValue: {
            presets: [],
            isEnabled: () => false,
            presetId: () => 'aurora',
            setEnabled: jest.fn(),
            setPreset: jest.fn(),
          },
        },
        { provide: RouteReuseStrategy, useValue: {} },
        { provide: ConfirmationService, useValue: { close: jest.fn() } },
        {
          provide: AuthStorageService,
          useValue: { authData$: of({ token: null, email: null }) },
        },
        {
          provide: AppUpdateService,
          useValue: {
            isDownloading: signal(false),
            isUpdateDownloaded: signal(false),
            statusLabel: signal(''),
            updateVersion: signal(null),
            checkForUpdates: jest.fn(),
            quitAndInstall: jest.fn(),
          },
        },
      ],
    })
      .overrideComponent(SettingsComponent, {
        set: {
          imports: [TranslatePipe],
          template: `
            <div data-test="tab-general">{{ 'settings.tabs.general' | translate }}</div>
            <div data-test="tab-displays">{{ 'settings.tabs.displays' | translate }}</div>
            <div data-test="lang-label">{{ 'settings.general.language' | translate }}</div>
            <div data-test="songs-hint">{{ 'settings.general.songsVersionHint' | translate: songsVersionHintParams() }}</div>
          `,
        },
      })
      .compileComponents();

    const fixture = TestBed.createComponent(SettingsComponent);
    const component = fixture.componentInstance;
    component.activeTab = 5;
    fixture.detectChanges();

    expect(component.languageOptions.map((o) => o.code)).toEqual([
      'ru',
      'en',
      'ky',
      'kk',
    ]);
    expect(component.languageOptions.every((o) => Boolean(o.flagUrl))).toBe(true);
    expect(
      fixture.nativeElement.querySelector('[data-test="tab-general"]').textContent
    ).toContain('Общие');

    component.onLanguageChange('en');
    fixture.detectChanges();
    expect(component.activeTab).toBe(5);
    expect(saveLanguage).toHaveBeenCalledWith('en');
    expect(
      fixture.nativeElement.querySelector('[data-test="tab-general"]').textContent
    ).toContain('General');
    expect(
      fixture.nativeElement.querySelector('[data-test="lang-label"]').textContent
    ).toContain('Interface language');
    expect(component.roleOptions()[0].label).toBe('Main hall');

    component.onLanguageChange('ky');
    fixture.detectChanges();
    expect(component.activeTab).toBe(5);
    expect(
      fixture.nativeElement.querySelector('[data-test="tab-general"]').textContent
    ).toContain('Жалпы');

    component.onLanguageChange('kk');
    fixture.detectChanges();
    expect(component.activeTab).toBe(5);
    expect(
      fixture.nativeElement.querySelector('[data-test="tab-general"]').textContent
    ).toContain('Жалпы');
    expect(
      fixture.nativeElement.querySelector('[data-test="lang-label"]').textContent
    ).toContain('Интерфейс тілі');
  });

  it('reactively translates MainComponent and AppComponent menus and supports newSongsEnabled mode', async () => {
    await TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {} },
        { provide: BASE_API_TOKEN, useValue: '' },
        { provide: UserSettingsService, useValue: userSettingsMock },
        { provide: SettingsService, useValue: settingsSrvMock },
        { provide: WindowService, useValue: windowSrvMock },
        { provide: BridgeService, useValue: { windowSrv: windowSrvMock } },
        { provide: Store, useValue: { select: () => new Subject(), dispatch: jest.fn() } },
        { provide: LoadingStatusService, useValue: {} },
        {
          provide: SnowfallManager,
          useValue: {
            updateRoute: jest.fn(),
            applyInitialEnabled: jest.fn(),
            ensureRunning: jest.fn(),
          },
        },
        {
          provide: AmbientBackgroundManager,
          useValue: { setEnabled: jest.fn(), setPreset: jest.fn() },
        },
        { provide: IconsService, useValue: { registerIcons: jest.fn() } },
        { provide: ConfirmationService, useValue: { close: jest.fn() } },
        {
          provide: StartupReadinessService,
          useValue: {
            isLoading: signal(false),
            finishNavigation: jest.fn(),
            finishSettings: jest.fn(),
            finishDictionaries: jest.fn(),
            fail: jest.fn(),
          },
        },
        { provide: BibleApiService, useValue: { getTranslates: () => of([]) } },
        { provide: SongsApiService, useValue: { getAllSongBooks: () => of([]) } },
        { provide: WindowChromeService, useValue: { enabled: signal(false) } },
        {
          provide: MainComponentService,
          useValue: {
            hideMainHeader: signal(false),
            $disableSidebar: signal(false),
            templatesMap$: of(new Map()),
            clearTemplates: jest.fn(),
          },
        },
        {
          provide: AppUpdateService,
          useValue: {
            isUpdateDownloaded: signal(false),
            updateVersion: signal(null),
            quitAndInstall: jest.fn(),
          },
        },
        { provide: TourService, useValue: { end: jest.fn(), initialize: jest.fn(), start: jest.fn() } },
        { provide: OnboardingHelpService, useValue: { requestHelp: jest.fn() } },
      ],
    })
      .overrideComponent(MainComponent, {
        set: { imports: [], template: '' },
      })
      .overrideComponent(AppComponent, {
        set: { imports: [], template: '' },
      })
      .compileComponents();

    const i18n = TestBed.inject(I18nService);
    const mainFixture = TestBed.createComponent(MainComponent);
    const appFixture = TestBed.createComponent(AppComponent);

    const main = mainFixture.componentInstance;
    const app = appFixture.componentInstance;

    expect(main.pages()[0].label).toBe('Библия');
    expect(main.pages()[1].label).toBe('Песни');
    expect(main.pages()[5].label).toBe('Настройки');
    expect(app.pages()[0].label).toBe('Библия');
    expect(app.pages()[1].label).toBe('Песни');

    // Enable "Песни 2" mode
    userSettingsMock.setNewSongsEnabled(true);
    expect(main.pages()[1].label).toBe('Песни 2');
    expect(app.pages()[1].label).toBe('Песни 2');

    // Switch to English
    await i18n.setLanguage('en');
    expect(main.pages()[0].label).toBe('Bible');
    expect(main.pages()[1].label).toBe('Songs 2');
    expect(main.pages()[5].label).toBe('Settings');
    expect(app.pages()[0].label).toBe('Bible');
    expect(app.pages()[1].label).toBe('Songs 2');

    // Switch to Kyrgyz
    await i18n.setLanguage('ky');
    expect(main.pages()[0].label).toBe('Ыйык Китеп');
    expect(main.pages()[1].label).toBe('Ырлар 2');
    expect(main.pages()[5].label).toBe('Жөндөөлөр');

    // Switch to Kazakh and toggle back to classic songs
    userSettingsMock.setNewSongsEnabled(false);
    await i18n.setLanguage('kk');
    expect(main.pages()[0].label).toBe('Киелі кітап');
    expect(main.pages()[1].label).toBe('Әндер');
    expect(main.pages()[5].label).toBe('Баптаулар');
  });
});
