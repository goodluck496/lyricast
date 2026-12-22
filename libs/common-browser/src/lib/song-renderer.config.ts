import { InjectionToken } from '@angular/core';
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
