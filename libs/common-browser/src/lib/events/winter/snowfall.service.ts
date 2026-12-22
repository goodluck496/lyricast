import { Injectable, NgZone, OnDestroy, Optional } from '@angular/core';
import { Pages } from '../../pages.types';
import { setupSnowfall, SnowfallController } from './snow';

const STORAGE_KEY = 'lyricast.snow';
const DEFAULT_SIZE_SCALE = 1;
const CASTING_SIZE_SCALE = 1.3 * 2;
const PIXI_CASTING_SIZE_SCALE = DEFAULT_SIZE_SCALE * 2;

export interface SnowfallRouteProfile {
  disabled: boolean;
  sizeScale: number;
}

function hasConsecutiveSegments(
  segments: readonly string[],
  first: string,
  second: string,
): boolean {
  for (let i = 0; i < segments.length - 1; i++) {
    if (segments[i] === first && segments[i + 1] === second) {
      return true;
    }
  }
  return false;
}

export function resolveRouteProfile(url: string): SnowfallRouteProfile {
  const withoutQueryAndHash = url.split(/[?#]/, 1)[0] ?? '';
  let pathname = withoutQueryAndHash;

  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(pathname)) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      const schemeEnd = pathname.indexOf('://');
      const slashIndex = pathname.indexOf('/', schemeEnd + 3);
      pathname = slashIndex >= 0 ? pathname.slice(slashIndex) : '';
    }
  }

  const segments = pathname
    .split('/')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);

  if (hasConsecutiveSegments(segments, Pages.BIBLE_FEATURE, Pages.CASTING)) {
    return {
      disabled: true,
      sizeScale: DEFAULT_SIZE_SCALE,
    };
  }

  if (segments.some((segment, index) => segment === Pages.SONGS_FEATURE &&
    segments[index + 1] === 'pixi' && segments[index + 2] === Pages.CASTING)) {
    return { disabled: false, sizeScale: PIXI_CASTING_SIZE_SCALE };
  }

  if (
    hasConsecutiveSegments(segments, Pages.SONGS_FEATURE, Pages.CASTING) ||
    hasConsecutiveSegments(segments, Pages.FREE_SLIDE_FEATURE, Pages.CASTING)
  ) {
    return {
      disabled: false,
      sizeScale: CASTING_SIZE_SCALE,
    };
  }

  return {
    disabled: false,
    sizeScale: DEFAULT_SIZE_SCALE,
  };
}

@Injectable({ providedIn: 'root' })
export class SnowfallManager implements OnDestroy {
  private controller: SnowfallController | null = null;
  private enabled = false;
  private castingPaused = false;
  private routeProfile: SnowfallRouteProfile = {
    disabled: false,
    sizeScale: DEFAULT_SIZE_SCALE,
  };
  private hasUserMutation = false;
  private storageListenerAttached = false;

  private readonly handleStorageEvent = (event: StorageEvent): void => {
    if (event.key === null) {
      this.applyExternalEnabled(false);
      return;
    }

    if (event.key !== STORAGE_KEY) {
      return;
    }

    this.applyExternalEnabled(event.newValue === 'on');
  };

  constructor(@Optional() private readonly ngZone: NgZone | null = null) {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    this.routeProfile = resolveRouteProfile(window.location.pathname);

    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'on') {
        this.enabled = true;
      }
    } catch {
      this.enabled = false;
    }

    this.runOutsideAngular(() => {
      window.addEventListener('storage', this.handleStorageEvent);
      this.storageListenerAttached = true;
    });
  }

  ngOnDestroy(): void {
    if (this.storageListenerAttached && typeof window !== 'undefined') {
      window.removeEventListener('storage', this.handleStorageEvent);
      this.storageListenerAttached = false;
    }

    this.controller?.destroy();
    this.controller = null;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isCastingPaused(): boolean {
    return this.castingPaused;
  }

  getRouteProfile(): SnowfallRouteProfile {
    return { ...this.routeProfile };
  }

  setEnabled(value: boolean): void {
    this.hasUserMutation = true;
    this.enabled = value;
    try {
      localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
    } catch {
      // ignore storage errors
    }

    this.syncEngineState();
  }

  applyInitialEnabled(value: boolean): void {
    if (this.hasUserMutation) {
      return;
    }

    this.enabled = value;
    this.syncEngineState();
  }

  applyExternalEnabled(value: boolean): void {
    this.hasUserMutation = true;
    this.enabled = value;
    this.syncEngineState();
  }

  setCastingPaused(paused: boolean): void {
    this.castingPaused = paused;
    this.syncEngineState();
  }

  updateRoute(url: string): void {
    this.routeProfile = resolveRouteProfile(url);

    if (this.controller) {
      this.controller.setScale(this.routeProfile.sizeScale);
    }

    this.syncEngineState();
  }

  ensureRunning(): void {
    this.syncEngineState();
  }

  stop(): void {
    this.controller?.stop();
  }

  private shouldDisable(): boolean {
    return (
      !this.enabled ||
      this.castingPaused ||
      this.routeProfile.disabled ||
      typeof window === 'undefined'
    );
  }

  private syncEngineState(): void {
    if (this.shouldDisable()) {
      this.controller?.stop();
      return;
    }

    if (!this.controller) {
      this.controller = this.runOutsideAngular(() =>
        setupSnowfall({
          flakeCount: 60,
          flakeColor: '#ddeeff',
          sizeScale: this.routeProfile.sizeScale,
          shouldDisable: () => this.shouldDisable(),
        }),
      );
      return;
    }

    this.controller.setScale(this.routeProfile.sizeScale);
    if (!this.controller.isRunning()) {
      this.runOutsideAngular(() => {
        this.controller?.resume();
      });
    }
  }

  private runOutsideAngular<T>(fn: () => T): T {
    return this.ngZone ? this.ngZone.runOutsideAngular(fn) : fn();
  }
}
