import {
  ActivatedRouteSnapshot,
  Route,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { MainComponent } from './pages/main/main.component';
import { MainComponentService, Pages } from '@lyri-cast/common-browser';
import { Component, inject } from '@angular/core';
import { SongsApiService } from '@lyri-cast/data-access-songs';
import { catchError, map, of } from 'rxjs';
import { provideState } from '@ngrx/store';
import { provideEffects } from '@ngrx/effects';
import { SongFeatureName, SongPageReducers, SongForCastingEffects } from '@lyri-cast/song-store';
import { BibleFeatureName, BibleReducers, BibleCastingPageEffects } from '@lyri-cast/bible-store';

@Component({
  standalone: true,
  selector: 'lyri-empty-page',
  template: '',
})
class EmptyPageComponent {}

function ensureSongDictionariesGuard(
  state?: RouterStateSnapshot
): import('rxjs').Observable<boolean | UrlTree> {
  const songsApi = inject(SongsApiService);
  const router = inject(Router);

  // Allow dictionaries page itself, even if there are no local dictionaries,
  // otherwise we'd get an infinite redirect loop. Also bypass for casting pages.
  if (
    state?.url?.includes(`/${Pages.MAIN}/dictionaries`) ||
    state?.url?.includes(`/${Pages.CASTING}`) ||
    state?.url?.includes('/casting') ||
    state?.url?.includes('/stage-display') ||
    state?.url?.includes('/obs')
  ) {
    return of(true);
  }

  return songsApi.getAllSongBooks().pipe(
    map((books) => {
      if (Array.isArray(books) && books.length > 0) {
        return true;
      }
      return router.createUrlTree(['/', Pages.MAIN, 'dictionaries']);
    }),
    catchError(() => of(router.createUrlTree(['/', Pages.MAIN, 'dictionaries'])))
  );
}

export const appRoutes: Route[] = [
  {
    path: 'auth/callback',
    loadComponent: () =>
      import('./auth/auth-callback.component').then((c) => c.AuthCallbackComponent),
  },
  {
    path: 'dictionaries',
    redirectTo: `${Pages.MAIN}/dictionaries`,
    pathMatch: 'full',
  },
  {
    path: 'song-dictionaries',
    redirectTo: `${Pages.MAIN}/dictionaries`,
    pathMatch: 'full',
  },
  {
    path: Pages.MAIN,
    component: MainComponent,
    canActivate: [
      (_: ActivatedRouteSnapshot, rss: RouterStateSnapshot) =>
        ensureSongDictionariesGuard(rss),
      (_: ActivatedRouteSnapshot, rss: RouterStateSnapshot) => {
        return !rss.url.includes(Pages.CASTING);
      },
    ],
    children: [
      {
        path: 'dictionaries',
        loadComponent: () =>
          import('./pages/dictionaries-page/dictionaries-page.component').then(
            (c) => c.DictionariesPageComponent
          ),
      },
      {
        path: Pages.SONGS_FEATURE,
        loadChildren: () =>
          import('@lyri-cast/song-feature').then((c) => c.SongFeatureRoutes),
      },
      {
        path: Pages.BIBLE_FEATURE,
        loadChildren: () =>
          import('@lyri-cast/bible-feature').then((c) => c.bibleFeatureRoutes),
      },
      {
        path: Pages.FREE_SLIDE_FEATURE,
        loadChildren: () =>
          import('@lyri-cast/free-slide-feature').then(
            (c) => c.freeSlideFeatureRoutes
          ),
      },
      {
        path: Pages.PROGRAMS,
        loadComponent: () =>
          import('./pages/programs-page/programs-page.component').then(
            (c) => c.ProgramsPageComponent
          ),
      },
      {
        path: Pages.QUIZ_FEATURE,
        loadChildren: () =>
          import('@lyri-cast/quiz-feature').then((c) => c.quizFeatureRoutes),
      },
      {
        path: Pages.SETTINGS,
        loadComponent: () =>
          import('./pages/settings/settings.component').then(
            (c) => c.SettingsComponent
          ),
        canActivate: [
          () => {
            const mainCmpService = inject(MainComponentService);

            mainCmpService.$disableSidebar.set(true);
          },
        ],
        canDeactivate: [
          () => {
            const mainCmpService = inject(MainComponentService);

            mainCmpService.$disableSidebar.set(false);
          },
        ],
      },
      // {
      //   path: Pages.TEST,
      //   loadComponent: () =>
      //     import('./pages/test-page/test-pixi-editor3/test-pixi-editor3.component').then(
      //       (c) => c.TestPixiEditorV2Component
      //     ),
      // },
    ],
  },
  {
    path: Pages.SONGS_FEATURE,
    loadChildren: () =>
      import('@lyri-cast/song-feature').then((c) => c.SongFeatureRoutes),
    canActivate: [
      (_: ActivatedRouteSnapshot, rss: RouterStateSnapshot) =>
        ensureSongDictionariesGuard(rss),
    ],
  },
  {
    path: Pages.BIBLE_FEATURE,
    loadChildren: () =>
      import('@lyri-cast/bible-feature').then((c) => c.bibleFeatureRoutes),
  },
  {
    path: Pages.FREE_SLIDE_FEATURE,
    loadChildren: () =>
      import('@lyri-cast/free-slide-feature').then(
        (c) => c.freeSlideFeatureRoutes
      ),
  },

  {
    path: Pages.QUIZ_FEATURE,
    loadChildren: () =>
      import('@lyri-cast/quiz-feature').then(
        (c) => c.quizFeatureRoutes,
      ),
  },

  {
    path: 'stage-display',
    providers: [
      provideState(SongFeatureName, SongPageReducers),
      provideState(BibleFeatureName, BibleReducers),
      provideEffects(SongForCastingEffects, BibleCastingPageEffects),
    ],
    loadComponent: () =>
      import('./pages/stage-display/stage-display.component').then(
        (c) => c.StageDisplayComponent
      ),
  },
  {
    path: 'obs',
    loadComponent: () =>
      import('./pages/obs-stream/obs-stream.component').then(
        (c) => c.ObsStreamComponent
      ),
  },
  {
    path: 'obs/:channelId',
    loadComponent: () =>
      import('./pages/obs-stream/obs-stream.component').then(
        (c) => c.ObsStreamComponent
      ),
  },

  { path: 'EMPTY', component: EmptyPageComponent },
];
