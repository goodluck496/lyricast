import { Routes } from '@angular/router';
import { Pages, SidebarService, songVersionGuard } from '@lyri-cast/common-browser';
import { provideState, Store } from '@ngrx/store';
import {
  SongActions,
  SongActionsEnum,
  SongForCastingEffects,
  SongFeatureName,
  SongPageReducers,
  SongsPageEffects,
} from '@lyri-cast/song-store';
import { provideEffects } from '@ngrx/effects';
import { inject } from '@angular/core';
import { IconsService } from '@lyri-cast/svg-icons';
import { lyriPlay } from '@lyri-cast/svg-icons/lyri-icons/lyri-play.icon';
import { lyriStop } from '@lyri-cast/svg-icons/lyri-icons/lyri-stop.icon';

export const SongFeatureRoutes: Routes = [
  { path: 'pixi', loadChildren: () => import('@lyri-cast/songs2-feature').then(m => m.songs2Routes) },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: Pages.SONGS,
  },
  {
    path: Pages.SONGS,
    canActivate: [songVersionGuard(false)],
    loadComponent: () =>
      import('./lib/pages/song-page/song-page.component').then(
        (p) => p.SongPageComponent
      ),
    resolve: [
      () => {
        const iconSrv = inject(IconsService);
        return iconSrv.registerIcons([lyriPlay, lyriStop]);
      },
    ],
    canDeactivate: [
      () => {
        const store = inject(Store);

        store.dispatch(SongActions[SongActionsEnum.pauseCasting]());
        store.dispatch(SongActions[SongActionsEnum.stopCasting]());

        return true;
      },
    ],
    providers: [
      provideState(SongFeatureName, SongPageReducers),
      provideEffects(SongsPageEffects),
    ],
  },
  {
    path: Pages.CASTING,
    loadComponent: () =>
      import('./lib/pages/casting/casting.component').then(
        (p) => p.CastingComponent
      ),
    providers: [
      provideState(SongFeatureName, SongPageReducers),
      provideEffects(SongForCastingEffects),
    ],
  },
];
