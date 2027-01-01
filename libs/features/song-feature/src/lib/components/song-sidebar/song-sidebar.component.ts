import { stageSongFrame } from '@lyri-cast/common-browser';
import { StageScreenComponent } from '@lyri-cast/ui-lib';
import { songProgress } from '../pixi-song-player/song-pixi-frame';
import { PixiSongControlsComponent } from '../pixi-song-player/pixi-song-controls.component';
import { SongBlackoutService } from '../../services/song-blackout.service';
import { PixiSongPlayerComponent } from '../pixi-song-player/pixi-song-player.component';
import { SONG_RENDERER_CONFIG } from '@lyri-cast/common-browser';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { SongCastingPreviewComponent } from '../casting-preview/song-casting-preview.component';
import { NavigatorFeatureComponent } from '@lyri-cast/navigator-feature';
import {
  selectCastingFrozen,
  selectCastingProcess,
  selectNavigateState,
  selectCastingPaused,
  SongActions,
  SongActionsEnum,
} from '@lyri-cast/song-store';
import { SongPageSelectService } from '../../pages/song-page/song-page-select.service';
import { AppActions, I18nService, selectOpenedWindow, SidebarService, WindowService, SettingsService, BridgeService, Pages, DEFAULT_CASTING_PAGE_CONFIG, CastingAppearanceService, TranslatePipe } from '@lyri-cast/common-browser';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AppWindowTypes, APP_COMMON_ACTIONS } from '@lyri-cast/common-electron';
import { map, Observable, firstValueFrom, BehaviorSubject, combineLatest, take } from 'rxjs';
import { skip, filter } from 'rxjs/operators';
import { SongsApiService } from '@lyri-cast/data-access-songs';
import { CastingService } from '../../services/casting.service';
import { Store } from '@ngrx/store';
import { Actions } from '@ngrx/effects';
import { SongSidebarData } from '../../types';
import {
  TourAnchorPrimeNgDirective,
  TourPrimeNgModule,
} from 'ngx-ui-tour-primeng';
import { SplitButtonModule } from 'primeng/splitbutton';
import { MenuItem } from 'primeng/api';
import { CastingAppearanceControlsComponent } from '@lyri-cast/asset-management';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { FormsModule } from '@angular/forms';
import { SongTextLayoutService } from '../../services/song-text-layout.service';
import { snapshot } from '@lyri-cast/common';

@Component({
  selector: 'lyri-song-sidebar',
  standalone: true,
  imports: [
    CommonModule,
    SongCastingPreviewComponent,
    StageScreenComponent,
    PixiSongPlayerComponent,
    PixiSongControlsComponent,
    NavigatorFeatureComponent,
    TourAnchorPrimeNgDirective,
    TourPrimeNgModule,
    SplitButtonModule,
    CastingAppearanceControlsComponent,
    ToggleSwitchModule,
    TooltipModule,
    FormsModule,
    TranslatePipe,
  ],
  templateUrl: './song-sidebar.component.html',
  styleUrl: './song-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SongSidebarComponent {
  private songPageSelectSrv = inject(SongPageSelectService);
  private readonly songsApiService = inject(SongsApiService);
  private readonly castingSrv = inject(CastingService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly elRef = inject(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly store = inject(Store);
  castingIsPaused$ = this.store.select(selectCastingPaused);
  castingIsFrozen$ = this.store.select(selectCastingFrozen);
  openedCastingWindow$ = this.store
    .select(selectOpenedWindow)
    .pipe(map((e) => !!e));
  private readonly actions$ = inject(Actions);
  private readonly sidebarService =
    inject<SidebarService<SongSidebarData>>(SidebarService);
  private readonly windowSrv = inject(WindowService);
  private readonly settingsSrv = inject(SettingsService);
  private readonly bridge = inject(BridgeService);
  readonly appearanceService = inject(CastingAppearanceService);
  readonly rendererConfig = inject(SONG_RENDERER_CONFIG);
  readonly textLayout = inject(SongTextLayoutService);
  private readonly i18n = inject(I18nService);
  private readonly lang$ = toObservable(this.i18n.language);

  activePreviewTab: 'main' | 'stage' = 'main';
  readonly clockTime = signal<string>(new Date().toLocaleTimeString('ru-RU'));
  private clockInterval: any;

  readonly activeChannels$ = this.settingsSrv
    .getChannelsObservable()
    .pipe(map((channels) => channels.filter((c) => c.enabled)));

  readonly isLive$ = combineLatest([
    this.castingIsPaused$,
    this.openedCastingWindow$,
  ]).pipe(map(([paused, opened]) => !paused && opened));

  readonly hasObsChannel$ = this.settingsSrv
    .getChannelsObservable()
    .pipe(
      map((channels) =>
        channels.some(
          (c) =>
            c.enabled &&
            (c.role === 'lower_third' || c.targetType === 'obs_web')
        )
      )
    );

  readonly hasNdiChannel$ = this.settingsSrv
    .getChannelsObservable()
    .pipe(
      map((channels) =>
        channels.some((c) => c.enabled && c.targetType === 'ndi')
      )
    );

  private readonly stageProcess = toSignal(this.store.select(selectCastingProcess));
  private readonly stageNavigate = toSignal(this.store.select(selectNavigateState));
  private readonly stagePaused = toSignal(this.castingIsPaused$, { initialValue: true });
  readonly stageFrame = computed(() => {
    const process = this.stageProcess();
    if (process && !this.stagePaused()) return stageSongFrame(process, this.stageNavigate());
    return stageSongFrame({
      song: this.songPageSelectSrv.selectedSong() ?? undefined,
      lyrics: this.songPageSelectSrv.selectedLyricsForCasting(),
      currentLyric: this.songPageSelectSrv.selectedLyric() ?? undefined,
      fromIndex: this.currentLyricIndex() ?? 0,
    });
  });
  readonly stageTitle = computed(() => (!this.stagePaused() ? this.stageProcess()?.song.title : null)
    ?? this.songPageSelectSrv.selectedSong()?.title ?? '');

  readonly currentSongNumber = computed(() => this.songPageSelectSrv.selectedSong()?.number ?? null);
  readonly currentSongProgress = computed(() => songProgress(
    this.songPageSelectSrv.selectedLyricsForCasting(), this.currentLyricIndex()
  ));
  readonly currentSongKey = computed(() => {
    const song = this.songPageSelectSrv.selectedSong();
    return song ? `${song.bookName.fileKey}:${song.number}` : '';
  });
  readonly currentLyricIndex = computed(() => this.songPageSelectSrv.selectedLyricLine()?.globalSongIndex ?? null);
  readonly currentLyricTitle = computed(() => this.songPageSelectSrv.selectedLyric()?.sectionTitle ?? '');
  readonly currentLyricText = computed(() => {
    const line = this.songPageSelectSrv.selectedLyricLine();
    return line ? this.textLayout.formatHtmlForDisplay(line.text) : '';
  });

  readonly nextLyricText = computed(() => {
    const line = this.songPageSelectSrv.selectedLyricLine();
    if (!line) return '';
    const lyrics = this.songPageSelectSrv.selectedLyricsForCasting();
    const allLines = lyrics.flatMap((l) => l.lines);
    const next = allLines.find(
      (l) => l.globalSongIndex === line.globalSongIndex + 1
    );
    return next ? this.textLayout.formatHtmlForDisplay(next.text) : '';
  });

  constructor() {
    this.clockInterval = setInterval(() => {
      this.clockTime.set(new Date().toLocaleTimeString('ru-RU'));
    }, 1000);
    this.destroyRef.onDestroy(() => {
      if (this.clockInterval) {
        clearInterval(this.clockInterval);
      }
    });
  }

  isOpeningWindow = new BehaviorSubject<boolean>(false);

  closeMenuItems$: Observable<MenuItem[]> = combineLatest([
    this.openedCastingWindow$,
    this.isOpeningWindow,
    this.lang$,
  ]).pipe(
    map(([isOpen, isOpening]) => [
      {
        label: isOpening
          ? this.i18n.t('common.casting.openingWindow')
          : this.i18n.t('common.casting.openWindow'),
        icon: isOpening ? 'pi pi-spin pi-spinner' : 'pi pi-external-link',
        command: () => this.onOpenEmptyWindow(),
        disabled: isOpen || isOpening,
      },
      {
        label: this.i18n.t('common.close'),
        icon: 'pi pi-times',
        command: () => this.onCloseCasting(),
        disabled: !isOpen || isOpening,
      },
    ])
  );

  onStartCasting(fromSelectedBlock = false): void {
    const payload =
      this.songPageSelectSrv.getStartCastingPayload(fromSelectedBlock);
    if (!payload) {
      return;
    }

    this.openedCastingWindow$.pipe(take(1)).subscribe((isOpen) => {
      if (!isOpen) {
        this.isOpeningWindow.next(true);
        setTimeout(() => this.isOpeningWindow.next(false), 1200);
      }
      this.castingSrv.openCastingPageHandler({
        ...payload,
        appearance: this.appearanceService.appearance(),
      });
    });
  }

  onPauseCasting(): void {
    this.castingSrv.pauseCasting();
  }

  onFreezeToggle(frozen: boolean): void {
    this.store.dispatch(SongActions[SongActionsEnum.setFreezeCasting]({ frozen }));
  }

  onToggleFreeze(): void {
    const isFrozen = !!snapshot(this.castingIsFrozen$);
    this.onFreezeToggle(!isFrozen);
  }

  onCloseCasting(): void {
    this.castingSrv.closeCasting();
  }

  private readonly blackout = inject(SongBlackoutService);
  get isBlackoutAll(): boolean { return this.blackout.active(); }

  onBlackoutAllToggle(enabled: boolean): void {
    this.blackout.set(enabled);
  }

  async onOpenEmptyWindow(): Promise<void> {
    if (!this.windowSrv.hasElectron || this.isOpeningWindow.value) return;

    this.isOpeningWindow.next(true);
    try {
      await this.settingsSrv.init();
      this.store.dispatch(SongActions[SongActionsEnum.stopCasting]());

      await this.settingsSrv.openActiveCastingWindows({
        featurePath: [...this.rendererConfig.castingFeaturePath.split('/'), Pages.CASTING],
        onMainWindowProcId: (procId) => {
          this.store.dispatch(
            AppActions.setProcId({ procId, pageType: AppWindowTypes.CASTING })
          );
        },
      });
    } finally {
      this.isOpeningWindow.next(false);
    }
  }

  onNavigateSlide(dir: 'prev' | 'next') {
    const navigatePayload = this.songPageSelectSrv.getNavigatePayload(dir);
    if (!navigatePayload) {
      console.log('Cancel navigate payload', dir);
      return;
    }
    this.castingSrv.navigateSlide(navigatePayload);
  }

  onFitTextAutoWrapToggle(enabled: boolean): void {
    this.textLayout.setFitTextAutoWrapEnabled(enabled);

    if (snapshot(this.castingIsPaused$)) {
      return;
    }

    this.onStartCasting(true);
  }
}
