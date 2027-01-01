import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { stageSongFrame, stageTextLines } from './stage-content';
import { StageScreenComponent } from '@lyri-cast/ui-lib';
import { Store } from '@ngrx/store';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BridgeService, I18nService, TranslatePipe } from '@lyri-cast/common-browser';
import { combineLatest } from 'rxjs';
import { firstValueFrom, filter, take } from 'rxjs';
import { NavigationEnd, Router } from '@angular/router';
import { APP_COMMON_ACTIONS } from '@lyri-cast/common-electron';
import {
  selectCastingProcess as selectSongCasting,
  selectNavigateState as selectSongNavigate,
  SongPresentationNavigatePayload,
  SongStartCastingPayload,
} from '@lyri-cast/song-store';
import {
  selectCastingProcess as selectBibleCasting,
  BibleStartCastingPayload,
  selectCastingProcessNavigate as selectBibleNavigate,
  selectCastingPaused as selectBiblePaused,
} from '@lyri-cast/bible-store';

@Component({
  selector: 'lyri-stage-display',
  standalone: true,
  imports: [StageScreenComponent],
  templateUrl: './stage-display.component.html',
  styleUrl: './stage-display.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StageDisplayComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly store = inject(Store);
  private readonly bridge = inject(BridgeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router, { optional: true });

  currentTime = signal('');
  clockIntervalId: ReturnType<typeof setInterval> | null = null;

  contentType = signal<'song' | 'bible' | 'idle'>('idle');
  headerTitle = signal('');
  slideIndicator = signal('');

  currentText = signal<string[]>([]);
  nextText = signal<string[]>([]);

  operatorMessage = signal<string | null>(null);
  isBlackout = signal(false);

  private songNavigation: SongPresentationNavigatePayload | null = null;
  private replaceText(current: string[], next: string[]): void {
    this.currentText.set(current); this.nextText.set(next);
  }

  ngOnInit() {
    this.updateClock();
    this.clockIntervalId = setInterval(() => this.updateClock(), 1000);

    combineLatest([this.store.select(selectSongCasting), this.store.select(selectSongNavigate)])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([process, navigation]) => {
        this.songNavigation = navigation;
        if (process) this.handleSongCasting(process);
        else if (this.contentType() === 'song') this.clearContent();
        this.cdr.markForCheck();
      });

    combineLatest([this.store.select(selectBibleCasting), this.store.select(selectBibleNavigate), this.store.select(selectBiblePaused)])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([process, navigation, paused]) => {
        if (process && !paused) {
          this.handleBibleCasting(process, navigation?.nextIndex, navigation?.currentContent.text);
        } else if (this.contentType() === 'bible') this.clearContent();
        this.cdr.markForCheck();
      });

    // Direct bridge events listener for emergency signals and operator messages
    this.bridge.queueEvents
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((evt) => {
        if (!evt) return;
        if (evt.event === 'BLACKOUT_ALL' || evt.event === 'BLACKOUT_STAGE') {
          const payload = evt.payload;
          this.isBlackout.set(typeof payload === 'object' && payload !== null && 'active' in payload && typeof payload.active === 'boolean' ? payload.active : !this.isBlackout());
          this.cdr.markForCheck();
        } else if (evt.event === 'STAGE_ALERT_MESSAGE') {
          const payload = evt.payload;
          this.operatorMessage.set(typeof payload === 'object' && payload !== null && 'message' in payload && typeof payload.message === 'string' ? payload.message : null);
          this.cdr.markForCheck();
        }
      });
  }

  async ngAfterViewInit() {
    if (this.router?.getCurrentNavigation?.()) {
      await firstValueFrom(this.router.events.pipe(
        filter(event => event instanceof NavigationEnd), take(1), takeUntilDestroyed(this.destroyRef)
      ), { defaultValue: null });
    }
    if (this.destroyRef.destroyed) return;
    this.bridge.windowSrv.electronContext.send({
      event: APP_COMMON_ACTIONS.openedPage,
      payload: { state: 'after-view-init', page: 'stage-display' },
    });
  }

  ngOnDestroy() {
    if (this.clockIntervalId) {
      clearInterval(this.clockIntervalId);
    }
  }

  private updateClock() {
    const now = new Date();
    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const seconds = now.getSeconds().toString().padStart(2, '0');
    this.currentTime.set(`${hours}:${minutes}:${seconds}`);
  }

  private clearContent() {
    this.contentType.set('idle');
    this.replaceText([], []);
    this.headerTitle.set('');
    this.slideIndicator.set('');
  }

  private handleSongCasting(payload: SongStartCastingPayload) {
    this.contentType.set('song');
    this.headerTitle.set(payload.song?.title || this.i18n.t('common.casting.songFallback'));
    const frame = stageSongFrame(payload, this.songNavigation);
    this.slideIndicator.set(frame.total ? `${frame.position + 1} / ${frame.total}` : '');
    this.replaceText(frame.current, frame.next);
  }

  private handleBibleCasting(payload: BibleStartCastingPayload, index = payload.fromIndex, current?: string[]) {
    this.contentType.set('bible');
    this.headerTitle.set(`${payload.book?.title?.full ?? ''} ${payload.chapter?.number ?? ''}`);
    const verses = payload.content ?? [];
    const position = Math.max(0, verses.findIndex(verse => verse.number === index));
    const verse = verses[position];
    this.replaceText(stageTextLines(current ?? verse?.text ?? []), stageTextLines(verses[position + 1]?.text ?? []));
    this.slideIndicator.set(verse ? this.i18n.t('common.casting.verseNumber', { number: index ?? verse.number }) : '');
  }
}
