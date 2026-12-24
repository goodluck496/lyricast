import { ChangeDetectorRef, signal } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Actions } from '@ngrx/effects';
import { provideMockStore } from '@ngrx/store/testing';
import { Store } from '@ngrx/store';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';
import { InputTextModule } from 'primeng/inputtext';
import { PopoverModule } from 'primeng/popover';
import { SearchFeatureComponent, SearchTypeTabs } from './search-feature/search-feature.component';
import { SongSearchService } from './song-search.service';
import { BibleSearchService } from './bible-search.service';
import { SongSearchResultComponent } from './components/song-search-result/song-search-result.component';
import { activeSongSearchPath, songSearchDestination } from './song-search-route';
import { SongActions, SongActionsEnum } from '@lyri-cast/song-store';

describe('Global search on Pixi songs', () => {
  it('uses the selected version when opening songs from another section', () => {
    expect(songSearchDestination('/main/bible-feature/bible', true)).toEqual(['main', 'songs-feature', 'pixi', 'songs']);
    expect(songSearchDestination('/main/bible-feature/bible', false)).toEqual(['main', 'songs-feature', 'songs']);
  });
  const router = { url: '/main/songs-feature/pixi/songs', events: new Subject(),
    isActive: jest.fn((path: string) => `/${path}` === router.url), navigate: jest.fn().mockResolvedValue(true) };
  const search = jest.fn(() => of([]));
  beforeEach(() => {
    router.url = '/main/songs-feature/pixi/songs'; router.navigate.mockClear(); search.mockClear();
    TestBed.configureTestingModule({ providers: [
      provideMockStore({ initialState: {} }), { provide: Router, useValue: router },
      { provide: Actions, useValue: new Actions(EMPTY) },
      { provide: ChangeDetectorRef, useValue: { detectChanges: jest.fn() } },
      { provide: SongSearchService, useValue: { searchResult$: new BehaviorSubject([]), isLoading: signal(false) } },
    ] });
    TestBed.overrideComponent(SearchFeatureComponent, { set: {
      imports: [InputTextModule, ReactiveFormsModule, PopoverModule],
      providers: [
        { provide: SongSearchService, useValue: { apiSrv: { getAllSongBooks: () => of([]) }, search } },
        { provide: BibleSearchService, useValue: { apiSrv: { getTranslates: () => of([]) }, search: () => of(null) } },
      ],
      template: `<input pInputText [formControl]="searchControl" (click)="onClickInput($event)" /><p-popover #searchOverlay />`,
    } });
  });
  it('opens Songs search by click and sends the query to the song service', fakeAsync(() => {
    const fixture = TestBed.createComponent(SearchFeatureComponent); fixture.detectChanges();
    const component = fixture.componentInstance;
    const show = jest.spyOn(component.searchOverlay(), 'show').mockImplementation(() => {});
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.click();
    expect(component.activeTab.value).toBe(SearchTypeTabs.SONGS);
    expect(show).toHaveBeenCalled();
    component.searchControl.setValue('Слава'); tick(510);
    expect(search).toHaveBeenLastCalledWith('Слава');
    fixture.destroy();
  }));
  it('selects Songs tab on Ctrl+F in the Pixi section', fakeAsync(() => {
    const fixture = TestBed.createComponent(SearchFeatureComponent); fixture.detectChanges();
    const component = fixture.componentInstance;
    const show = jest.spyOn(component.searchOverlay(), 'show').mockImplementation(() => {});
    const event = new KeyboardEvent('keydown', { code: 'KeyF', ctrlKey: true, cancelable: true });
    window.dispatchEvent(event); tick(60);
    expect(event.defaultPrevented).toBe(true);
    expect(component.activeTab.value).toBe(SearchTypeTabs.SONGS);
    expect(show).toHaveBeenCalled(); fixture.destroy();
  }));
  it('keeps selecting and playing search results in Pixi rather than navigating to HTML', async () => {
    const component = TestBed.runInInjectionContext(() => new SongSearchResultComponent());
    const dispatch = jest.spyOn(TestBed.inject(Store), 'dispatch');
    const value = { number: 7, title: 'Song', inlineContent: 'Text', bookName: { fileKey: 'book', humanName: 'Book' } };
    await component.onSelectSearchElement(value);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(SongActions[SongActionsEnum.selectSongByNumber]({ data: { number: 7, bookKey: 'book' } }));
    await component.onPlaySearchElement(new MouseEvent('click'), value);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(SongActions[SongActionsEnum.requestAutoStartCasting]({ data: { number: 7, bookKey: 'book' } }));
  });
  it('recognizes both routes with query params and preserves HTML default elsewhere', () => {
    expect(activeSongSearchPath('/main/songs-feature/pixi/songs?x=1#part')).toEqual(['main','songs-feature','pixi','songs']);
    expect(activeSongSearchPath('/main/songs-feature/songs')).toEqual(['main','songs-feature','songs']);
    expect(activeSongSearchPath('/songs-feature/pixi/casting')).toBeNull();
    expect(songSearchDestination('/main/bible-feature/bible')).toEqual(['main','songs-feature','songs']);
  });
});
