import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BridgeService } from '@lyri-cast/common-browser';

@Injectable({ providedIn: 'root' })
export class SongBlackoutService {
  private readonly bridge = inject(BridgeService);
  readonly active = signal(false);
  constructor() {
    this.bridge.queueEvents.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event?.event !== 'BLACKOUT_ALL') return;
      const payload: unknown = event.payload;
      if (typeof payload === 'object' && payload !== null && 'active' in payload && typeof payload.active === 'boolean') {
        this.active.set(payload.active);
      }
    });
  }
  set(active: boolean): void {
    this.active.set(active);
    this.bridge.send('BLACKOUT_ALL', { active });
  }
  toggle(): void { this.set(!this.active()); }
}
