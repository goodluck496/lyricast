import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Store } from '@ngrx/store';
import { of, Subject } from 'rxjs';
import {
  AppUpdateService,
  BridgeService,
  I18nService,
  UserSettingsService,
  WindowService,
} from '@lyri-cast/common-browser';
import { BibleApiService } from '@lyri-cast/data-access-bible';
import { SongsApiService } from '@lyri-cast/data-access-songs';
import { DictionariesPageComponent } from './dictionaries-page.component';
import { StageDisplayComponent } from '../stage-display/stage-display.component';
import { SplashScreenComponent } from '../../components/splash-screen/splash-screen.component';
import { StartupReadinessService } from '../../startup/startup-readiness.service';

describe('Feature pages and shared messages i18n (LC-65)', () => {
  const saveLanguage = jest.fn(() => Promise.resolve());

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('switches DictionariesPageComponent headings and hints across all 4 languages', async () => {
    await TestBed.configureTestingModule({
      imports: [DictionariesPageComponent],
      providers: [
        provideNoopAnimations(),
        { provide: UserSettingsService, useValue: { saveLanguage } },
        { provide: SongsApiService, useValue: { getAllSongBooks: () => of([{ fileKey: 'a', humanName: 'A' }]) } },
        { provide: BibleApiService, useValue: { getTranslates: () => of([{ keyForSearch: 'rst', title: 'RST' }]) } },
      ],
    }).compileComponents();

    const i18n = TestBed.inject(I18nService);
    const fixture = TestBed.createComponent(DictionariesPageComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Справочники');
    expect(fixture.nativeElement.textContent).toContain('Локальные справочники: 1');

    await i18n.setLanguage('en');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Dictionaries');
    expect(fixture.nativeElement.textContent).toContain('Local dictionaries: 1');

    await i18n.setLanguage('ky');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Сөздүктөр');

    await i18n.setLanguage('kk');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Анықтамалықтар');
  });

  it('localizes StageDisplayComponent labels and SplashScreenComponent loading/error states', async () => {
    const startupError = signal<string | null>(null);

    await TestBed.configureTestingModule({
      imports: [StageDisplayComponent, SplashScreenComponent],
      providers: [
        provideNoopAnimations(),
        { provide: UserSettingsService, useValue: { saveLanguage } },
        { provide: Store, useValue: { select: () => of(null) } },
        {
          provide: BridgeService,
          useValue: {
            queueEvents: new Subject(),
            windowSrv: { electronContext: { send: jest.fn() } },
          },
        },
        {
          provide: StartupReadinessService,
          useValue: {
            error: startupError.asReadonly(),
            retry: jest.fn(),
          },
        },
      ],
    }).compileComponents();

    const i18n = TestBed.inject(I18nService);

    const stageFixture = TestBed.createComponent(StageDisplayComponent);
    stageFixture.detectChanges();
    expect(stageFixture.nativeElement.querySelector('main').getAttribute('aria-label')).toBe('ТЕКУЩИЙ СЛАЙД');
    expect(stageFixture.nativeElement.querySelector('.stage-current').textContent).toBe('');

    await i18n.setLanguage('en');
    stageFixture.detectChanges();
    expect(stageFixture.nativeElement.querySelector('main').getAttribute('aria-label')).toBe('CURRENT SLIDE');
    expect(stageFixture.nativeElement.querySelector('.stage-current').textContent).toBe('');

    const splashFixture = TestBed.createComponent(SplashScreenComponent);
    splashFixture.detectChanges();
    expect(splashFixture.nativeElement.textContent).toContain(
      'Loading dictionaries and preparing interface'
    );

    startupError.set('Network error');
    splashFixture.detectChanges();
    expect(splashFixture.nativeElement.textContent).toContain('Retry launch');
  });

  it('computes AppUpdateService statusLabel reactively when language changes', async () => {
    await TestBed.configureTestingModule({
      providers: [
        { provide: UserSettingsService, useValue: { saveLanguage } },
        {
          provide: WindowService,
          useValue: {
            hasElectron: false,
            electronContext: {
              onAppUpdateStatus: jest.fn(),
              checkForAppUpdates: jest.fn(),
            },
          },
        },
      ],
    });

    const i18n = TestBed.inject(I18nService);
    const updates = TestBed.inject(AppUpdateService);

    expect(updates.statusLabel()).toBe('Проверить обновления');

    updates.handleStatus({ type: 'download-progress', percent: 42 });
    expect(updates.statusLabel()).toBe('Загрузка: 42%');

    await i18n.setLanguage('en');
    expect(updates.statusLabel()).toBe('Downloading: 42%');

    await i18n.setLanguage('ky');
    expect(updates.statusLabel()).toBe('Жүктөлүүдө: 42%');

    await i18n.setLanguage('kk');
    expect(updates.statusLabel()).toBe('Жүктелуде: 42%');
  });
});
