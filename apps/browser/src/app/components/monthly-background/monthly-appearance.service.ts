import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { MONTHLY_PREVIEW } from './monthly-preview.generated';

type MonthlyEffect = 'snow' | 'ice' | 'rain' | 'petals' | 'pollen' | 'fireflies' | 'seeds' | 'leaves' | 'mist';

interface MonthlyAppearance {
  readonly name: string;
  readonly effect: MonthlyEffect;
  readonly accent: string;
}

export const MONTHLY_APPEARANCES: readonly MonthlyAppearance[] = [
  { name: 'Январь', effect: 'snow', accent: '#d9efff' },
  { name: 'Февраль', effect: 'ice', accent: '#e3d9ff' },
  { name: 'Март', effect: 'rain', accent: '#b9dedf' },
  { name: 'Апрель', effect: 'rain', accent: '#c2e6cc' },
  { name: 'Май', effect: 'petals', accent: '#ffe9df' },
  { name: 'Июнь', effect: 'pollen', accent: '#fff0b0' },
  { name: 'Июль', effect: 'fireflies', accent: '#e9f6a0' },
  { name: 'Август', effect: 'seeds', accent: '#ffd79a' },
  { name: 'Сентябрь', effect: 'leaves', accent: '#e6c371' },
  { name: 'Октябрь', effect: 'leaves', accent: '#e6a062' },
  { name: 'Ноябрь', effect: 'mist', accent: '#b4c5d8' },
  { name: 'Декабрь', effect: 'snow', accent: '#dfedff' },
];

export function monthlyAppearance(date: Date) {
  const index = Number.isNaN(date.getTime()) ? 0 : date.getMonth();
  return {
    ...MONTHLY_APPEARANCES[index],
    // Three atlas columns and four rows, January to December.
    position: `${(index % 3) * 50}% ${Math.floor(index / 3) * 100 / 3}%`,
  };
}

@Injectable({ providedIn: 'root' })
export class MonthlyAppearanceService {
  // One selection per launch keeps splash and workspace in sync.
  readonly current = monthlyAppearance(new Date());
  readonly preview = MONTHLY_PREVIEW;
  readonly fullImageReady = signal(false);

  constructor() {
    const image = new Image();
    let disposed = false;
    image.decoding = 'async';
    image.onload = () => {
      image.decode().then(() => {
        if (!disposed) this.fullImageReady.set(true);
      }).catch(() => undefined); // Keep the thumbnail if decoding fails.
    };
    image.src = new URL('assets/seasonal/monthly-nature-atlas.png', document.baseURI).href;
    inject(DestroyRef).onDestroy(() => {
      disposed = true;
      image.onload = null;
    });
  }

  readonly particles = Array.from({ length: 16 }, (_, index) => ({
    id: index,
    left: `${(index * 37 + 11) % 100}%`,
    delay: `${-(index * 0.73)}s`,
    duration: `${7 + index % 6}s`,
    size: `${3 + index % 4}px`,
  }));
}
