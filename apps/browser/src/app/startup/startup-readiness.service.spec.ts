import { Component, inject, NgZone, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { I18nService, LoadingStatusService } from '@lyri-cast/common-browser';
import { StartupReadinessService } from './startup-readiness.service';
import { startupLoadingInterceptor } from './startup-loading.interceptor';

jest.mock('@lyri-cast/common-browser', () => ({
  LoadingStatusService: class {},
  I18nService: class {},
}));

@Component({ standalone: true, template: '' })
class RenderHost {
  readonly startup = inject(StartupReadinessService);
}

describe('Startup readiness', () => {
  const pageLoading = {
    isInitialLoading: signal(true),
    finishInitialLoading: () => pageLoading.isInitialLoading.set(false),
  };
  let frames: Map<number, FrameRequestCallback>;
  let frameId: number;

  beforeEach(() => {
    pageLoading.isInitialLoading.set(true);
    frames = new Map();
    frameId = 0;
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
      frames.set(++frameId, callback);
      return frameId;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
    TestBed.configureTestingModule({
      imports: [RenderHost],
      providers: [
        { provide: LoadingStatusService, useValue: pageLoading },
        {
          provide: I18nService,
          useValue: { t: () => 'Не удалось загрузить данные приложения.' },
        },
        provideHttpClient(withInterceptors([startupLoadingInterceptor])),
        provideHttpClientTesting(),
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    TestBed.resetTestingModule();
    jest.restoreAllMocks();
  });

  function paint() {
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach(callback => callback(0));
  }

  function ready() {
    const fixture = TestBed.createComponent(RenderHost);
    const startup = fixture.componentInstance.startup;
    startup.finishNavigation(false);
    startup.finishSettings();
    startup.finishDictionaries();
    return { fixture, startup };
  }

  it('waits for every dictionary response and the final rendered frame', () => {
    const { fixture, startup } = ready();
    const http = TestBed.inject(HttpClient);
    http.get('/bible/translates').subscribe();
    http.get('/songs/book-names').subscribe();
    const requests = TestBed.inject(HttpTestingController);
    requests.expectOne('/bible/translates').flush([]);
    fixture.detectChanges();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    paint(); paint();
    expect(startup.isLoading()).toBe(true);
    requests.expectOne('/songs/book-names').flush([]);
    fixture.detectChanges();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    expect(startup.isLoading()).toBe(true);
    paint();
    expect(startup.isLoading()).toBe(true);
    paint();
    expect(startup.isLoading()).toBe(false);
  });

  it('keeps the splash for Bible chapter preparation after dictionaries load', () => {
    const { fixture, startup } = ready();
    pageLoading.isInitialLoading.set(true);
    startup.finishNavigation(true);
    fixture.detectChanges();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    paint(); paint();
    expect(startup.isLoading()).toBe(true);
    pageLoading.finishInitialLoading();
    fixture.detectChanges();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    paint(); paint();
    expect(startup.isLoading()).toBe(false);
  });

  it('cancels dismissal when a chained request starts before the next paint', () => {
    const { fixture, startup } = ready();
    fixture.detectChanges();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    paint();
    const finish = startup.beginRequest();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    paint();
    expect(startup.isLoading()).toBe(true);
    finish();
    fixture.detectChanges();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    paint(); paint();
    expect(startup.isLoading()).toBe(false);
  });

  it('shows a startup error instead of revealing an unusable interface', () => {
    const { fixture, startup } = ready();
    TestBed.inject(HttpClient).get('/bible/translates').subscribe({ error: () => undefined });
    TestBed.inject(HttpTestingController).expectOne('/bible/translates')
      .flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    paint(); paint();
    expect(startup.error()).toContain('Не удалось загрузить');
    expect(startup.isLoading()).toBe(true);
  });

  it('does not dismiss on navigation alone while settings or dictionaries are pending', () => {
    const fixture = TestBed.createComponent(RenderHost);
    const startup = fixture.componentInstance.startup;
    startup.finishNavigation(false);
    fixture.detectChanges();
    TestBed.inject(NgZone).run(() => TestBed.tick());
    paint(); paint();
    expect(startup.isLoading()).toBe(true);
    startup.finishSettings();
    expect(startup.canDismiss()).toBe(false);
    startup.finishDictionaries();
    expect(startup.canDismiss()).toBe(true);
  });
});
