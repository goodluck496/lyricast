import { TestBed } from '@angular/core/testing';
import { NavigationCancel, NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { MainComponentService } from './main-component.service';

describe('MainComponentService shell navigation', () => {
  it('restores the header when leaving a cached presentation and hides irrelevant search', () => {
    const router = { url: '/main/free-slider-feature/slide/deck', events: new Subject() };
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: router }] });
    const shell = TestBed.inject(MainComponentService);
    expect(shell.hideMainHeader()).toBe(true);
    const navigate = (url: string) => {
      router.url = url;
      router.events.next(new NavigationEnd(1, url, url));
    };
    navigate('/main/songs-feature/songs');
    expect(shell.hideMainHeader()).toBe(false);
    navigate('/main/free-slider-feature/slide/deck');
    expect(shell.hideMainHeader()).toBe(true);
    navigate('/main/bible-feature/bible');
    expect(shell.hideMainHeader()).toBe(false);
    navigate('/main/quiz-feature/quiz');
    expect(shell.hideMainHeader()).toBe(true);
    navigate('/main/settings');
    expect(shell.hideMainHeader()).toBe(true);
    navigate('/main/free-slider-feature/main');
    expect(shell.hideMainHeader()).toBe(false);
    router.events.next(new NavigationCancel(2, '/main/settings', 'cancelled'));
    expect(shell.hideMainHeader()).toBe(false);
  });
});
