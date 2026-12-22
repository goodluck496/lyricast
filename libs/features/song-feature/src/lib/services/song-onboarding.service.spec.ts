import { fakeAsync, flushMicrotasks, TestBed, tick } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { TourService } from 'ngx-ui-tour-primeng';
import { SongOnboardingService } from './song-onboarding.service';

describe('Song onboarding activation', () => {
  const selected = { fromAnchorId: 'songs:song', toAnchorId: 'songs:lyric-index-0' };
  let steps: Subject<unknown>;
  let tour: { initialize: jest.Mock; start: jest.Mock; end: jest.Mock; next: jest.Mock; stepShow$: Subject<unknown> };
  beforeEach(() => {
    steps = new Subject<unknown>();
    tour = { initialize: jest.fn(), start: jest.fn(), end: jest.fn(), next: jest.fn(), stepShow$: steps };
    TestBed.configureTestingModule({ providers: [{ provide: TourService, useValue: tour }] });
  });
  afterEach(() => { document.querySelectorAll('tour-step-template').forEach(node => node.remove()); });

  it('does not start a tour when the initial song is selected automatically', () => {
    const service = TestBed.inject(SongOnboardingService);
    service.goToOrRestart(selected);
    expect(tour.initialize).not.toHaveBeenCalled();
    expect(tour.start).not.toHaveBeenCalled();
    expect(tour.next).not.toHaveBeenCalled();
  });
  it('preserves manual start and advances the active song-selection step', fakeAsync(() => {
    const service = TestBed.inject(SongOnboardingService);
    service.start();
    const overlay = document.createElement('tour-step-template'); document.body.appendChild(overlay);
    steps.next({ step: { anchorId: 'songs:song' } });
    service.goToOrRestart(selected); flushMicrotasks(); tick(20);
    expect(tour.start).toHaveBeenCalledTimes(1);
    expect(tour.next).toHaveBeenCalledTimes(1);
  }));
  it('does not reopen a closed or ended tour after selecting another song', fakeAsync(() => {
    const service = TestBed.inject(SongOnboardingService);
    service.start();
    const overlay = document.createElement('tour-step-template'); document.body.appendChild(overlay);
    steps.next({ step: { anchorId: 'songs:song' } }); tick(20);
    overlay.remove();
    service.goToOrRestart(selected); flushMicrotasks();
    service.end(); service.goToOrRestart(selected); flushMicrotasks();
    expect(tour.start).toHaveBeenCalledTimes(1);
    expect(tour.initialize).toHaveBeenCalledTimes(1);
    expect(tour.next).not.toHaveBeenCalled();
  }));
});
