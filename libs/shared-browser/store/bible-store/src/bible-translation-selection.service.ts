import { effect, inject, Injectable } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  AppLanguage,
  DEFAULT_APP_LANGUAGE,
  I18nService,
} from '@lyri-cast/common-browser';
import { BibleTranslateShort } from '@lyri-cast/entities';
import {
  defer,
  distinctUntilChanged,
  map,
  Observable,
  of,
  startWith,
} from 'rxjs';
import {
  normalizeBibleLanguage,
  resolveBibleTranslation,
  ResolveBibleTranslationOptions,
} from './bible-translation-resolver';

interface ScopedManualSelection {
  readonly key: string;
  readonly locale: string;
}

@Injectable({ providedIn: 'root' })
export class BibleTranslationSelectionService {
  private readonly i18n = inject(I18nService, { optional: true });
  private readonly rawLanguage$: Observable<AppLanguage>;
  private manualSelection: ScopedManualSelection | null = null;
  private lastResolvedLocale: string | null = null;
  private lastObservedLocale: string | null = null;
  private localeInvalidated = false;

  constructor() {
    this.lastObservedLocale = this.getActiveLocale();

    if (this.i18n) {
      const i18n = this.i18n;
      effect(() => {
        const activeLocale = this.normalizeActiveLocale(i18n.language());
        if (
          this.lastObservedLocale !== null &&
          this.lastObservedLocale !== activeLocale
        ) {
          this.manualSelection = null;
          this.localeInvalidated = true;
        }
        this.lastObservedLocale = activeLocale;
      });
      this.rawLanguage$ = toObservable(i18n.language);
    } else {
      this.rawLanguage$ = of(DEFAULT_APP_LANGUAGE);
    }
  }

  private getCurrentLanguage(): AppLanguage {
    return this.i18n?.language() ?? DEFAULT_APP_LANGUAGE;
  }

  private normalizeActiveLocale(locale?: string | null): string {
    return (
      normalizeBibleLanguage(locale ?? this.getCurrentLanguage()) ??
      DEFAULT_APP_LANGUAGE
    );
  }

  private getActiveLocale(): string {
    return this.normalizeActiveLocale(this.getCurrentLanguage());
  }

  private syncManualSelectionLocale(locale?: string | null): string {
    const normalizedLocale = this.normalizeActiveLocale(locale);
    if (
      this.manualSelection &&
      this.manualSelection.locale !== normalizedLocale
    ) {
      this.manualSelection = null;
    }
    return normalizedLocale;
  }

  normalizeLanguage(lang: string | null | undefined): string | null {
    return normalizeBibleLanguage(lang);
  }

  observeLanguage(): Observable<AppLanguage> {
    return defer(() =>
      this.rawLanguage$.pipe(
        map(() => this.getCurrentLanguage()),
        startWith(this.getCurrentLanguage()),
        distinctUntilChanged()
      )
    );
  }

  hasLocaleChanged(locale?: string | null): boolean {
    const normalizedLocale = this.normalizeActiveLocale(locale);
    return (
      this.localeInvalidated ||
      (this.lastResolvedLocale !== null &&
        this.lastResolvedLocale !== normalizedLocale)
    );
  }

  markManualSelection(
    translateKey: string | null | undefined,
    locale?: string | null
  ): void {
    const normalizedKey = translateKey?.trim();
    const activeLocale = this.getActiveLocale();
    const targetLocale = this.normalizeActiveLocale(locale ?? activeLocale);
    this.lastObservedLocale = activeLocale;

    if (!normalizedKey) {
      this.manualSelection = null;
      return;
    }

    this.manualSelection = {
      key: normalizedKey,
      locale: targetLocale,
    };
    this.lastResolvedLocale = targetLocale;
    this.localeInvalidated = false;
  }

  clearManualSelection(): void {
    this.manualSelection = null;
  }

  getManualSelectionKey(locale?: string | null): string | null {
    this.syncManualSelectionLocale(locale);
    return this.manualSelection?.key ?? null;
  }

  resolveTranslation(
    translates: readonly BibleTranslateShort[],
    options: ResolveBibleTranslationOptions = {}
  ): BibleTranslateShort | null {
    const preferredLocale =
      options.preferredLocale ?? this.getCurrentLanguage();
    const normalizedLocale = this.syncManualSelectionLocale(preferredLocale);
    const preferredKey =
      options.preferredKey !== undefined
        ? options.preferredKey
        : this.manualSelection?.key ?? null;

    const resolved = resolveBibleTranslation(translates, {
      preferredLocale,
      preferredKey,
    });

    if (resolved) {
      this.lastResolvedLocale = normalizedLocale;
      this.lastObservedLocale = this.getActiveLocale();
      this.localeInvalidated = false;
    }

    return resolved;
  }
}
