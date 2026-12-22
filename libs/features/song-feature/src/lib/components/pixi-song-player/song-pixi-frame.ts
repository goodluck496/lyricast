import { LyricForCasting } from '@lyri-cast/entities';
import {
  SongPresentationNavigatePayload,
  SongStartCastingPayload,
} from '@lyri-cast/song-store';

export function songFrame(
  process: SongStartCastingPayload | null | undefined,
  navigate: SongPresentationNavigatePayload | null | undefined
): { text: string; title: string; index: number } {
  if (!process) return { text: '', title: '', index: 0 };
  // A new song can arrive before the previous navigation selector is cleared.
  const activeNavigate =
    navigate &&
    process.lyrics.some((item) => item.uniqId === navigate.currentLyric.uniqId)
      ? navigate
      : undefined;
  const index = activeNavigate?.index ?? process.fromIndex ?? 0;
  const lyric: LyricForCasting =
    activeNavigate?.currentLyric ?? process.currentLyric;
  const lines = lyric.lines;
  const line = lines.find((item) => item.globalSongIndex === index) ?? lines[0];
  return {
    text: line?.text ?? '',
    title: lyric.sectionTitle,
    index: line?.globalSongIndex ?? index,
  };
}

export function songHtmlToText(html: string): string {
  const element = document.createElement('div');
  element.innerHTML = html
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(p|div)>/gi, '\n');
  return (element.textContent ?? '').replace(/\u00a0/g, ' ').trim();
}

/** Position in the actual split slide sequence, including repeated choruses. */
export function songProgress(
  lyrics: readonly LyricForCasting[],
  index: number | null
): number {
  const lines = lyrics.flatMap(lyric => lyric.lines);
  const position = lines.findIndex(line => line.globalSongIndex === index);
  return position < 0 ? 0 : (position + 1) / lines.length;
}
