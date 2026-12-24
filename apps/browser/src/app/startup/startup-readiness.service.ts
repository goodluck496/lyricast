import {
  afterNextRender, computed, DestroyRef, effect, inject, Injectable, Injector, signal,
} from '@angular/core';
import { LoadingStatusService } from '@lyri-cast/common-browser';

@Injectable({ providedIn: 'root' })
export class StartupReadinessService {
  private readonly pageLoading = inject(LoadingStatusService);
  private readonly injector = inject(Injector);
  private readonly pendingRequests = signal(0);
  private readonly navigationReady = signal(false);
  private readonly settingsReady = signal(false);
  private readonly dictionariesReady = signal(false);
  readonly isLoading = signal(true);
  readonly error = signal<string | null>(null);
  readonly canDismiss = computed(() => this.isLoading() && !this.error()
    && this.navigationReady() && this.settingsReady() && this.dictionariesReady()
    && !this.pageLoading.isInitialLoading() && this.pendingRequests() === 0);

  constructor() {
    let frame: number | undefined;
    effect((onCleanup) => {
      if (!this.canDismiss()) return;
      // Wait for Angular to commit the final data, then let the browser paint it.
      const render = afterNextRender(() => {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (this.canDismiss()) this.isLoading.set(false);
          });
        });
      }, { injector: this.injector });
      onCleanup(() => {
        render.destroy();
        if (frame !== undefined) cancelAnimationFrame(frame);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      if (frame !== undefined) cancelAnimationFrame(frame);
    });
  }

  finishNavigation(requiresPageData: boolean): void {
    this.navigationReady.set(true);
    if (!requiresPageData) this.pageLoading.finishInitialLoading();
  }

  finishSettings(): void { this.settingsReady.set(true); }
  finishDictionaries(): void { this.dictionariesReady.set(true); }

  beginRequest(): () => void {
    if (!this.isLoading()) return () => undefined;
    this.pendingRequests.update(count => count + 1);
    let completed = false;
    return () => {
      if (completed) return;
      completed = true;
      this.pendingRequests.update(count => count - 1);
    };
  }

  fail(message: string): void {
    if (this.isLoading()) this.error.set(message);
  }

  retry(): void { window.location.reload(); }
}
