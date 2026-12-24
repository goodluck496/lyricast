import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { UserSettingsService, WindowService, songVersionGuard } from '@lyri-cast/common-browser';

@Component({ standalone: true, template: '' })
class SongPageStub {}

describe('Application song version preference', () => {
  let persisted: Record<string, unknown>;
  const save = jest.fn(async (settings: Record<string, unknown>) => { persisted = settings; });
  beforeEach(() => {
    localStorage.removeItem('lyricast.newSongsEnabled');
    persisted = { theme: 'dark' };
    save.mockClear();
    TestBed.configureTestingModule({ providers: [
      { provide: WindowService, useValue: { electronContext: {
        loadUserSettings: () => Promise.resolve(persisted), saveUserSettings: save,
      } } },
      provideRouter([
        { path: 'main/songs-feature/songs', component: SongPageStub, canActivate: [songVersionGuard(false)] },
        { path: 'main/songs-feature/pixi/songs', component: SongPageStub, canActivate: [songVersionGuard(true)] },
      ]),
    ] });
  });
  afterEach(() => localStorage.removeItem('lyricast.newSongsEnabled'));

  it('defaults to the old version and persists a change without losing existing settings', async () => {
    const settings = TestBed.inject(UserSettingsService);
    expect(settings.newSongsEnabled()).toBe(false);
    await settings.setNewSongsEnabled(true);
    expect(settings.songsPagePath()).toEqual(['main', 'songs-feature', 'pixi', 'songs']);
    expect(persisted).toEqual({ theme: 'dark', newSongsEnabled: true });
    expect(localStorage.getItem('lyricast.newSongsEnabled')).toBe('true');
    await settings.setNewSongsEnabled(false);
    expect(persisted.newSongsEnabled).toBe(false);
  });

  it.each([true, false])('redirects direct access to the hidden version (new: %s)', async enabled => {
    persisted.newSongsEnabled = enabled;
    const hidden = enabled ? '/main/songs-feature/songs' : '/main/songs-feature/pixi/songs';
    const selected = enabled ? '/main/songs-feature/pixi/songs' : '/main/songs-feature/songs';
    const selection = '?book=test&number=42#block-2';
    await RouterTestingHarness.create(hidden + selection);
    expect(TestBed.inject(Router).url).toBe(selected + selection);
    expect(TestBed.inject(UserSettingsService).newSongsEnabled()).toBe(enabled);
  });
});
