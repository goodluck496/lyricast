import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { WindowService } from '@lyri-cast/common-browser';

@Injectable({ providedIn: 'root' })
export class WindowChromeService {
  private readonly windowService = inject(WindowService);
  private readonly active = signal(false);
  readonly enabled = this.active.asReadonly();

  constructor() {
    const context = this.windowService.electronContext;
    let disposed = false;
    inject(DestroyRef).onDestroy(() => { disposed = true; });
    if (this.windowService.hasElectron && context.minimizeMainWindow && context.closeMainWindow) {
      context.getMainWindowChrome?.().then(({ customControls }) => {
        if (!disposed) this.active.set(customControls);
      }).catch(() => undefined);
    }
  }

  minimize(): void { this.windowService.electronContext.minimizeMainWindow?.(); }
  close(): void { this.windowService.electronContext.closeMainWindow?.(); }
}
