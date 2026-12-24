import { inject, InjectionToken } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserSettingsService } from './services/user-settings.service';
import { Pages } from './pages.types';

export interface SongRendererConfig {
  pixi: boolean;
  castingFeaturePath: string;
}
export const SONG_RENDERER_CONFIG = new InjectionToken<SongRendererConfig>(
  'song renderer',
  {
    providedIn: 'root',
    factory: () => ({ pixi: false, castingFeaturePath: Pages.SONGS_FEATURE }),
  }
);

export function isSongRendererRoute(
  url: string,
  config: SongRendererConfig
): boolean {
  const path = url.split('?')[0];
  return (
    path.includes(`/${Pages.SONGS_FEATURE}/`) &&
    path.includes(`/${Pages.SONGS_FEATURE}/pixi/`) === config.pixi
  );
}

export function songPagePath(config: SongRendererConfig): string[] {
  return [Pages.MAIN, ...config.castingFeaturePath.split('/'), Pages.SONGS];
}

export function songVersionGuard(pixi: boolean): CanActivateFn {
  return async (route) => {
    const settings = inject(UserSettingsService);
    const router = inject(Router);
    await settings.loadAndApplyAppearance();
    return settings.newSongsEnabled() === pixi
      ? true
      : router.createUrlTree(settings.songsPagePath(), { queryParams: route.queryParams, fragment: route.fragment ?? undefined });
  };
}
