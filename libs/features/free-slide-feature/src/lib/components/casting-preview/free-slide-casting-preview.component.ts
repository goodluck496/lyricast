import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnDestroy,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  BehaviorSubject,
  combineLatest,
  distinctUntilChanged,
  exhaustMap,
  map,
  of,
  scan,
  startWith,
  Subscription,
  switchMap,
  timer,
} from 'rxjs';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { Store } from '@ngrx/store';
import { SettingsService, TranslatePipe, WindowService } from '@lyri-cast/common-browser';
import type { NdiPreviewCursor, NdiPreviewFrame } from '@lyri-cast/common-electron';
import {
  selectFreeSlideCastingPaused,
  selectFreeSlideCastingProcess,
  selectFreeSlideNavigateState,
  selectFreeSlideSelected,
} from '@lyri-cast/free-slide-store';
import { AssetStorageService } from '@lyri-cast/form';
import { FreeSlideService } from '../../pages/free-slide-page/free-slide.service';
import { TextSlidePreviewHelper } from '../../utils/text-slide-preview.helper';

@Component({
  selector: 'lyri-free-slide-casting-preview',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './free-slide-casting-preview.component.html',
  styleUrl: './free-slide-casting-preview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FreeSlideCastingPreviewComponent implements OnDestroy {
  private store = inject(Store);
  private assetStorage = inject(AssetStorageService);
  private sanitizer = inject(DomSanitizer);
  private slideService = inject(FreeSlideService);

  private readonly electron = inject(WindowService).electronContext;
  private readonly settings = inject(SettingsService);

  protected readonly ndiPreviewUrl = toSignal(
    combineLatest([
      this.store.select(selectFreeSlideCastingProcess),
      this.store.select(selectFreeSlideCastingPaused),
      this.settings.getChannelsObservable(),
    ]).pipe(
      map(([process, paused, channels]) => {
        if (!process || paused) return undefined;
        const mainNdi = channels.filter(
          (channel) => channel.enabled && channel.targetType === 'ndi' && channel.role === 'main'
        );
        return (mainNdi.find(({ id }) => id === 'main') ?? mainNdi[0])?.id;
      }),
      distinctUntilChanged(),
      switchMap((channelId) => {
        if (!channelId || !this.electron.getNdiPreviewFrame) return of(null);

        let cursor: NdiPreviewCursor | undefined;
        return timer(0, 200).pipe(
          exhaustMap(async () => this.electron.getNdiPreviewFrame?.(channelId, cursor)
            .catch((): NdiPreviewFrame => ({ kind: 'waiting' }))),
          scan((currentUrl: string | null, frame) => {
            if (frame?.kind === 'unchanged') return currentUrl;
            cursor = frame?.kind === 'frame' ? frame.cursor : undefined;
            return frame?.kind === 'frame' ? 'data:image/jpeg;base64,' + frame.jpeg : null;
          }, null),
          startWith(null),
          distinctUntilChanged()
        );
      })
    ),
    { initialValue: null }
  );

  previewUrl$ = new BehaviorSubject<SafeUrl | null>(null);
  private sub?: Subscription;

  private readonly cache = new Map<string, SafeUrl>();
  private readonly inflight = new Map<string, Promise<string | undefined>>();
  private destroyed = false;
  private renderVersion = 0;

  constructor() {
    const live$ = this.slideService.livePreviewObjectUrl$;
    const selected$ = this.store.select(selectFreeSlideSelected);
    const navigate$ = this.store.select(selectFreeSlideNavigateState);

    // Prefetch previews for the whole deck so selection feels instant.
    this.sub = new Subscription();
    this.sub.add(
      this.slideService.slides$.subscribe((slides) => {
        for (const s of slides) {
          const assetId = s.previewAssetId;
          if (!assetId) continue;
          void this.prefetch(assetId);
        }
      })
    );

    this.sub.add(
      combineLatest([live$, navigate$, selected$, this.slideService.slides$]).subscribe(
        async ([liveUrl, nav, sel, slides]) => {
          const renderVersion = ++this.renderVersion;
          const selectedSlide = nav?.slide ?? sel;
          const slide = slides.find(slide => slide.id === selectedSlide?.id) ?? selectedSlide;
          if (!slide) {
            this.previewUrl$.next(null);
            return;
          }

          if (liveUrl) {
            this.previewUrl$.next(
              this.sanitizer.bypassSecurityTrustUrl(liveUrl)
            );
            return;
          }

          const contentPreviewUrl = TextSlidePreviewHelper.dataUrlFromContent(
            slide.content
          );
          if (contentPreviewUrl) {
            this.previewUrl$.next(
              this.sanitizer.bypassSecurityTrustUrl(contentPreviewUrl)
            );
            return;
          }

          const assetId = slide.previewAssetId;
          if (!assetId) {
            this.previewUrl$.next(null);
            return;
          }

          const cached = this.cache.get(assetId);
          if (cached) {
            this.previewUrl$.next(cached);
            return;
          }

          // Don't block UI: start fetch and update when ready.
          this.previewUrl$.next(null);
          const url = await this.prefetch(assetId);
          if (this.destroyed) return;
          if (renderVersion !== this.renderVersion) return;

          // Ensure the same slide is still selected and we are not showing live preview.
          const currentLive = this.slideService.livePreviewObjectUrl$.value;
          if (currentLive) return;

          if (url) {
            const safe = this.sanitizer.bypassSecurityTrustUrl(url);
            this.cache.set(assetId, safe);
            this.previewUrl$.next(safe);
          }
        }
      )
    );
  }

  private async prefetch(assetId: string): Promise<string | undefined> {
    if (this.cache.has(assetId)) {
      // Cached as SafeUrl; return the raw url is not necessary here.
      // But for the caller that wants to await, we still resolve to undefined.
      return undefined;
    }
    const existing = this.inflight.get(assetId);
    if (existing) return existing;

    const p = this.assetStorage
      .getAssetObjectURL(assetId)
      .then((url) => url || undefined)
      .finally(() => {
        this.inflight.delete(assetId);
      });
    this.inflight.set(assetId, p);
    return p;
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.sub?.unsubscribe();
  }
}
