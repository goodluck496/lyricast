import { Pages } from '@lyri-cast/common-browser';

const htmlSongPath = [Pages.MAIN, Pages.SONGS_FEATURE, Pages.SONGS];
const pixiSongPath = [Pages.MAIN, Pages.SONGS_FEATURE, 'pixi', Pages.SONGS];

export function activeSongSearchPath(url: string): string[] | null {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '');
  const route = [htmlSongPath, pixiSongPath].find(candidate => path === `/${candidate.join('/')}`);
  return route ? [...route] : null;
}

export function songSearchDestination(url: string, newSongsEnabled = false): string[] {
  return activeSongSearchPath(url) ?? [...(newSongsEnabled ? pixiSongPath : htmlSongPath)];
}
