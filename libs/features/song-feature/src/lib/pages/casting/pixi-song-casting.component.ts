import { presenterCommand } from '../../services/presenter-keys';
import { SongBlackoutService } from '../../services/song-blackout.service';
import { SongStartCastingPayload } from '@lyri-cast/song-store';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom, take } from 'rxjs';
import { Store } from '@ngrx/store';
import { APP_COMMON_ACTIONS } from '@lyri-cast/common-electron';
import {
  BridgeService,
  CastingAppearanceService,
  Pages,
  SnowfallManager,
} from '@lyri-cast/common-browser';
import {
  selectCastingAppearance,
  selectCastingPaused,
  selectCastingProcess,
  selectNavigateState,
  SongActions,
  SongActionsEnum,
} from '@lyri-cast/song-store';
import { PixiSongPlayerComponent } from '../../components/pixi-song-player/pixi-song-player.component';
import { songFrame, songProgress } from '../../components/pixi-song-player/song-pixi-frame';

@Component({
  selector: 'lyri-pixi-song-casting',
  standalone: true,
  imports: [PixiSongPlayerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<lyri-pixi-song-player
    [songNumber]="process()?.song?.number ?? null" [progress]="progress()" [sequenceKey]="sequenceKey()" [slideIndex]="frame().index"
    [text]="paused() ? '' : frame().text"
    [title]="frame().title"
    [appearance]="appearanceService.appearance()"
  />
  @if (blackout.active()) { <div class="blackout"></div> }`,
  styles: `:host { display:block;width:100%;height:100%;position:relative; } .blackout { position:absolute;inset:0;background:#000;z-index:100; }`,
})
export class PixiSongCastingComponent implements AfterViewInit {
  readonly blackout = inject(SongBlackoutService);
  private readonly snowfall = inject(SnowfallManager);
  private lastProcess: SongStartCastingPayload | null = null;
  private readonly store = inject(Store);
  private readonly bridge = inject(BridgeService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly appearanceService = inject(CastingAppearanceService);
  readonly process = toSignal(this.store.select(selectCastingProcess));
  readonly navigate = toSignal(this.store.select(selectNavigateState));
  readonly paused = toSignal(this.store.select(selectCastingPaused), {
    initialValue: true,
  });
  readonly sequenceKey = computed(() => {
    const song = this.process()?.song;
    return song ? `${song.bookName.fileKey}:${song.number}` : '';
  });
  readonly progress = computed(() => songProgress(this.process()?.lyrics ?? [], this.frame().index));
  readonly frame = computed(() => songFrame(this.process(), this.navigate()));

  constructor() {
    effect(() => this.snowfall.setCastingPaused(!this.process() || this.paused()));
    this.destroyRef.onDestroy(() => this.snowfall.setCastingPaused(false));
    effect(() => {
      const process = this.process();
      if (!process) return;
      const frame = this.frame();
      const currentLyric = process.lyrics.find(lyric => lyric.lines.some(line => line.globalSongIndex === frame.index)) ?? process.currentLyric;
      this.lastProcess = { ...process, currentLyric, fromIndex: frame.index, appearance: this.appearanceService.appearance() };
    });
    this.store
      .select(selectCastingAppearance)
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.appearanceService.set(value));
  }

  private readonly player = viewChild.required(PixiSongPlayerComponent);

  async ngAfterViewInit(): Promise<void> {
    // The bridge receiver filters by router.url, which is only committed when
    // navigation ends. Pixi may finish before that, especially on a warm start.
    const navigationReady = this.router.getCurrentNavigation()
      ? firstValueFrom(this.router.events.pipe(
          filter(event => event instanceof NavigationEnd),
          take(1),
          takeUntilDestroyed(this.destroyRef)
        ), { defaultValue: null })
      : Promise.resolve();
    await Promise.all([this.player().initialization, navigationReady]);
    if (this.destroyRef.destroyed || !this.bridge.windowSrv.hasElectron) return;
    this.bridge.windowSrv.electronContext.send({
      event: APP_COMMON_ACTIONS.openedPage,
      payload: { state: 'after-view-init', page: Pages.CASTING },
    });
  }

  @HostListener('window:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    const command = presenterCommand(event);
    if (!command) return;
    if (command === 'blackout') { event.preventDefault(); this.blackout.toggle(); return; }
    if (command === 'start') {
      if (this.paused() && this.lastProcess) {
        event.preventDefault();
        this.store.dispatch(SongActions[SongActionsEnum.startCasting](this.lastProcess));
      }
      return;
    }
    if (this.paused()) return;
    if (command === 'pause') {
      event.preventDefault(); this.store.dispatch(SongActions[SongActionsEnum.pauseCasting]()); return;
    }
    const direction = command === 'next' ? 1 : -1;
    const index = this.frame().index + direction;
    const lyric = this.process()?.lyrics.find((item) =>
      item.lines.some((line) => line.globalSongIndex === index)
    );
    if (!lyric) return;
    event.preventDefault();
    this.store.dispatch(
      SongActions[SongActionsEnum.slideNavigate]({ currentLyric: lyric, index })
    );
  }
}
