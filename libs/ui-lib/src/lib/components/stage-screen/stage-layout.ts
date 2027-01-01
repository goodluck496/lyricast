/** Maximize the current verse and up to two preview lines together within the viewport. */
export function fitStageContent(body: HTMLElement, copy: HTMLElement, preview: HTMLElement, hasNext: boolean): number {
  const available = body.clientHeight;
  const nextCopy = preview.querySelector<HTMLElement>('.stage-next__text');
  let low = 1;
  // The upper bound comes from one line's available height, not a font-size cap.
  let high = Math.max(1, available / 1.2);
  preview.style.display = hasNext ? 'block' : 'none';
  preview.style.setProperty('--preview-lines', '2');
  const measure = (size: number): number => {
    copy.style.fontSize = `${size}px`;
    const nextSize = size * .9;
    const nextHeight = 2 * nextSize * 1.3;
    preview.style.fontSize = `${nextSize}px`;
    preview.style.setProperty('--preview-height', `${nextHeight}px`);
    return copy.scrollHeight + (hasNext ? 32 + Math.min(nextCopy?.scrollHeight ?? nextHeight, nextHeight) : 0);
  };
  for (let i = 0; i < 16; i++) {
    const size = (low + high) / 2;
    if (measure(size) <= available - 1 && copy.scrollWidth <= body.clientWidth) low = size;
    else high = size;
  }
  measure(low);
  return copy.scrollHeight + 32;
}

/** Stage promotion is deliberately independent of slide transition settings. */
export interface StagePromotion {
  fromY: number;
  fromHeight: number;
  fromFont: number;
  targetFont: number;
}

export function promoteStageContent(incoming: HTMLElement, outgoing: HTMLElement | undefined, frame: StagePromotion): Animation[] {
  if (!incoming.animate) return [];
  const movement = incoming.animate([
    { transform: `translateY(${frame.fromY}px)`, fontSize: `${frame.fromFont}px`,
      clipPath: `inset(0px 0px calc(100% - ${frame.fromHeight}px) 0px)`, color: '#b6c4d5', fontWeight: 500 },
    { transform: 'translateY(0)', fontSize: `${frame.targetFont}px`,
      clipPath: 'inset(0px 0px 0px 0px)', color: '#ffffff', fontWeight: 650 },
  ], { duration: 500, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'both' });
  const fade = outgoing?.animate?.([{ opacity: 1 }, { opacity: 0 }],
    { duration: 420, easing: 'ease-out', fill: 'both' });
  return fade ? [movement, fade] : [movement];
}
