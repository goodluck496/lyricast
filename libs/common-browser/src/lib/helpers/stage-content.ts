import { htmlToPlainText } from './html-to-plain-text';
import { ISong, LyricForCasting } from '@lyri-cast/entities';

export function stageTextLines(blocks: string[]): string[] {
  return blocks.flatMap(block => htmlToPlainText(block).split('\n')).filter(line => line.trim());
}

export function stageSongFrame(process: { song?: Pick<ISong, 'lyrics'>; lyrics: LyricForCasting[]; currentLyric?: LyricForCasting; fromIndex?: number }, navigate?: { index?: number; currentLyric?: LyricForCasting } | null) {
  const lyrics = process.lyrics ?? [];
  const activeNavigate = navigate?.currentLyric && !lyrics.some(lyric => lyric.uniqId === navigate.currentLyric?.uniqId)
    ? null : navigate;
  const index = activeNavigate?.index ?? process.fromIndex ?? 0;
  const selected = activeNavigate?.currentLyric ?? process.currentLyric;
  // Each casting line is a slide/part, not necessarily a full verse or chorus.
  const slides = lyrics.flatMap(lyric => lyric.lines.map(line => ({ lyric, line })));
  let position = slides.findIndex(slide => slide.line.globalSongIndex === index);
  if (position < 0 && selected?.uniqId) position = slides.findIndex(slide => slide.lyric.uniqId === selected.uniqId);
  if (position < 0) position = Math.min(Math.max(0, index), Math.max(0, slides.length - 1));
  const part = (offset: number) => stageTextLines([slides[offset]?.line.text ?? '']);
  return { current: part(position), next: part(position + 1), position, total: slides.length };
}
