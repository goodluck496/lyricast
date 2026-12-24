import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { provideEffects } from '@ngrx/effects';
import { provideState, Store } from '@ngrx/store';
import { SONG_RENDERER_CONFIG, Pages, songVersionGuard } from '@lyri-cast/common-browser';
import {
  SongActions,
  SongActionsEnum,
  SongFeatureName,
  SongPageReducers,
  Songs2PageEffects,
  SongForCastingEffects,
} from '@lyri-cast/song-store';
import { IconsService } from '@lyri-cast/svg-icons';
import { lyriPlay } from '@lyri-cast/svg-icons/lyri-icons/lyri-play.icon';
import { lyriStop } from '@lyri-cast/svg-icons/lyri-icons/lyri-stop.icon';

export const songs2Routes: Routes = [
  {
    path: '',
    providers: [
      {
        provide: SONG_RENDERER_CONFIG,
        useValue: {
          pixi: true,
          castingFeaturePath: `${Pages.SONGS_FEATURE}/pixi`,
        },
      },
    ],
    children: [
      { path: '', pathMatch: 'full', redirectTo: Pages.SONGS },
      {
        path: Pages.SONGS,
        canActivate: [songVersionGuard(true)],
        loadComponent: () =>
          import('@lyri-cast/song-feature').then((m) => m.SongPageComponent),
        resolve: [
          () => inject(IconsService).registerIcons([lyriPlay, lyriStop]),
        ],
        providers: [
          provideState(SongFeatureName, SongPageReducers),
          provideEffects(Songs2PageEffects),
        ],
        canDeactivate: [
          () => {
            const store = inject(Store);
            store.dispatch(SongActions[SongActionsEnum.pauseCasting]());
            store.dispatch(SongActions[SongActionsEnum.stopCasting]());
            return true;
          },
        ],
      },
      {
        path: Pages.CASTING,
        loadComponent: () =>
          import('@lyri-cast/song-feature/pixi').then(
            (m) => m.PixiSongCastingComponent
          ),
        providers: [
          provideState(SongFeatureName, SongPageReducers),
          provideEffects(SongForCastingEffects),
        ],
      },
    ],
  },
];
