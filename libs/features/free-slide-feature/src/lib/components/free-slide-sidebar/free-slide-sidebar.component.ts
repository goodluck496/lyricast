import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigatorFeatureComponent } from '@lyri-cast/navigator-feature';
import { Store } from '@ngrx/store';
import { Actions, ofType } from '@ngrx/effects';
import {
  catchError,
  BehaviorSubject,
  combineLatest,
  debounceTime,
  filter,
  first,
  firstValueFrom,
  map,
  Observable,
  of,
  skip,
  take,
  withLatestFrom,
} from 'rxjs';
import {
  AppActions,
  BridgeService,
  DEFAULT_CASTING_PAGE_CONFIG,
  I18nService,
  Pages,
  selectOpenedWindow,
  SettingsService,
  TranslatePipe,
  WindowService,
} from '@lyri-cast/common-browser';
import { APP_COMMON_ACTIONS, AppWindowTypes } from '@lyri-cast/common-electron';

import { FreeSlideCastingPreviewComponent } from '../casting-preview/free-slide-casting-preview.component';
import { FreeSlideNdiPreviewComponent } from '../casting-preview/free-slide-ndi-preview.component';
import {
  FreeSlideActions,
  FreeSlideActionsEnum,
  FreeSlideState,
  selectFreeSlideCastingPaused,
  selectFreeSlideCastingProcess,
  selectFreeSlideNavigateState,
  selectFreeSlideSelected,
  selectGlobalTransition,
  selectSlideTransitions,
  selectFreeSlideCastingFrozen,
} from '@lyri-cast/free-slide-store';
import { FreeSlideService } from '../../pages/free-slide-page/free-slide.service';
import { filterEmpty } from '@lyri-cast/common';
import { FreeSlideApiService } from '@lyri-cast/free-slide';

import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { FormsModule } from '@angular/forms';
import { TabsModule } from 'primeng/tabs';
import { SlideTransitionEditorComponent } from '../slide-transition-editor/slide-transition-editor.component';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { SplitButtonModule } from 'primeng/splitbutton';
import { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MEDIA_CONTROL_EVENT, MEDIA_ERROR_EVENT, isMediaPlaybackError, slideMediaControls } from '../../services/native-media-casting.service';
import { YOUTUBE_CONTROL_EVENT, YoutubeCommand } from '../../services/youtube-casting.service';

@Component({
  selector: 'lyri-free-slide-sidebar',
  standalone: true,
  imports: [
    CommonModule,
    NavigatorFeatureComponent,
    FreeSlideCastingPreviewComponent,
    FreeSlideNdiPreviewComponent,
    ToggleSwitchModule,
    FormsModule,
    TabsModule,
    SlideTransitionEditorComponent,
    SplitButtonModule,
    ButtonModule,
    TranslatePipe,
  ],
  templateUrl: './free-slide-sidebar.component.html',
  styleUrl: './free-slide-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FreeSlideSidebarComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly freeSlideApi = inject(FreeSlideApiService);
  private readonly store = inject<Store<FreeSlideState>>(Store<FreeSlideState>);
  private readonly actions$ = inject(Actions);
  private readonly slideService = inject(FreeSlideService);
  private readonly windowSrv = inject(WindowService);
  private readonly settingsSrv = inject(SettingsService);
  private readonly bridge = inject(BridgeService);
  private readonly i18n = inject(I18nService);
  private readonly lang$ = toObservable(this.i18n.language);
  private applyingLoadedSettings = false;
  readonly mediaErrors = signal<Record<string, string>>({});

  constructor() {
    this.bridge.queueEvents.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event?.event !== MEDIA_ERROR_EVENT || !isMediaPlaybackError(event.payload)) return;
      const error = event.payload;
      this.mediaErrors.update(errors => ({ ...errors, [error.slideId + ':' + error.nodeId]: error.message }));
    });
  }

  slideTransitionEditor = viewChild(SlideTransitionEditorComponent);

  openedCastingWindow$ = this.store.select(selectOpenedWindow).pipe(
    map((e) => {
      return !!e;
    })
  );
  castingIsPaused$ = this.store.select(selectFreeSlideCastingPaused);
  youtubeControls$ = combineLatest([
    this.store.select(selectFreeSlideCastingProcess),
    this.store.select(selectFreeSlideNavigateState),
    this.castingIsPaused$,
  ]).pipe(map(([process, navigate, paused]) => {
    if (!process || paused) return null;
    const slide = navigate?.slide
      ? process.slides.find(({ id }) => id === navigate.slide.id) ?? navigate.slide
      : process.slides[process.fromIndex];
    if (!slide) return null;
    const videos = slideMediaControls(slide);
    return videos.length ? { slideId: slide.id, videos } : null;
  }));
  castingIsFrozen$ = this.store.select(selectFreeSlideCastingFrozen);
  liveSyncEnabled$ = this.slideService.liveSyncEnabled$.asObservable();
  isOpeningWindow = new BehaviorSubject<boolean>(false);

  controlMedia(slideId: string, nodeId: string, command: YoutubeCommand, youtube: boolean): void {
    if (command === 'play') {
      this.mediaErrors.update(errors => {
        const next = { ...errors };
        delete next[slideId + ':' + nodeId];
        return next;
      });
    }
    this.bridge.send(youtube ? YOUTUBE_CONTROL_EVENT : MEDIA_CONTROL_EVENT, { slideId, nodeId, command });
  }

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

  onLiveSyncToggle(isEnabled: boolean) {
    this.slideService.toggleLiveSync(isEnabled);

    if (isEnabled) {
      this.slideService.requestSaveCurrentSlide$.next();
    }
  }

  onStartCasting() {
    // Listen for the save to complete, then proceed with casting
    this.slideService.saveCompleted$.pipe(take(1)).subscribe(() => {
      this.store
        .select(selectFreeSlideSelected)
        .pipe(filterEmpty(), take(1))
        .subscribe((slide) => {
          // Get the latest slides data from the service
          const currentSlides = this.slideService.slides$.value;

          this.store.dispatch(
            FreeSlideActions[FreeSlideActionsEnum.openCasting]({
              slideId: slide.id,
              slides: currentSlides,
              fromIndex: slide.index,
            })
          );
        });

      // this.actions$.pipe(ofType(FreeSlideActions[FreeSlideActionsEnum.openCasting])).pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      //   console.log('openedPage?');
      // })
      // this.store.select(selectFreeSlideCastingStarted).pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      //   console.log('started?');
      //   const transitionEditor = this.slideTransitionEditor();
      //   if (transitionEditor) {
      //     transitionEditor.transitionForm.updateValueAndValidity();
      //   }
      // })
    });

    // Request the current slide to be saved
    this.slideService.requestSaveCurrentSlide$.next();
  }

  onStopCasting() {
    this.store.dispatch(FreeSlideActions[FreeSlideActionsEnum.stopCasting]());
  }

  async onCloseCasting() {
    await this.windowSrv.electronContext.closeWindow({ type: AppWindowTypes.CASTING });
    this.store.dispatch(AppActions.clearWindowId());
  }

  onPauseCasting() {
    this.store.dispatch(FreeSlideActions[FreeSlideActionsEnum.pauseCasting]());
  }

  onFreezeToggle(frozen: boolean) {
    this.store.dispatch(FreeSlideActions[FreeSlideActionsEnum.setFreezeCasting]({ frozen }));
  }

  async onOpenEmptyWindow(): Promise<void> {
    if (!this.windowSrv.hasElectron || this.isOpeningWindow.value) {
      return;
    }

    this.isOpeningWindow.next(true);
    try {
      await this.settingsSrv.init();
      this.store.dispatch(FreeSlideActions[FreeSlideActionsEnum.stopCasting]());

      await this.settingsSrv.openActiveCastingWindows({
        featurePath: [Pages.FREE_SLIDE_FEATURE, Pages.CASTING],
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

  ngOnInit(): void {
    this.slideService.currentPresentation$
      .pipe(
        filter((p: any) => !!p?.id),
        first()
      )
      .subscribe((p: any) => {
      this.freeSlideApi
        .getTransitionSettings(p.id)
        .pipe(
          first(),
          catchError(() => of({}))
        )
        .subscribe((settings: any) => {
          // Применяем настройки из БД и игнорируем автосохранение на это время
          this.applyingLoadedSettings = true;
          const gt = settings?.globalTransition;
          if (gt) {
            this.store.dispatch(
              FreeSlideActions[FreeSlideActionsEnum.setGlobalTransition]({ transition: gt })
            );
            const editor = this.slideTransitionEditor?.();
            if (editor && editor.useGlobalTransition && editor.transitionForm) {
              editor.transitionForm.patchValue({
                type: gt.type,
                duration: gt.duration,
                easing: gt.easing,
                delay: gt.delay || 0,
              }, { emitEvent: false });
            }
          }
          const st = settings?.slideTransitions;
          if (st && typeof st === 'object') {
            for (const key of Object.keys(st)) {
              this.store.dispatch(
                FreeSlideActions[FreeSlideActionsEnum.setSlideTransition]({ slideId: key, transition: st[key] })
              );
            }
          }
          // Определяем режим редактора и патчим форму для отображения значений
          const editor = this.slideTransitionEditor?.();
          if (editor && editor.transitionForm) {
            const hasGlobal = !!gt && gt.type !== 'none';
            if (hasGlobal) {
              editor.useGlobalTransition = true;
              editor.transitionForm.patchValue({
                type: gt.type,
                duration: gt.duration,
                easing: gt.easing,
                delay: gt.delay || 0,
              }, { emitEvent: false });
            } else if (st && typeof st === 'object') {
              this.store.select(selectFreeSlideSelected).pipe(first()).subscribe((sel: any) => {
                const t = sel?.id ? st[sel.id] : undefined;
                if (t) {
                  editor.useGlobalTransition = false;
                  editor.transitionForm.patchValue({
                    type: t.type,
                    duration: t.duration,
                    easing: t.easing,
                    delay: t.delay || 0,
                  }, { emitEvent: false });
                }
              });
            }
          }
          // Снимаем флаг после применения (микрозадача, чтобы actions$ успел обработать очереди)
          setTimeout(() => { this.applyingLoadedSettings = false; }, 0);
        });
    });

    this.actions$
      .pipe(
        ofType(
          FreeSlideActions[FreeSlideActionsEnum.setGlobalTransition],
          FreeSlideActions[FreeSlideActionsEnum.setSlideTransition]
        ),
        debounceTime(500),
        withLatestFrom(
          this.store.select(selectGlobalTransition),
          this.store.select(selectSlideTransitions),
          this.slideService.currentPresentation$
        ),
        filter(([_, __gt, __st, pres]) => !this.applyingLoadedSettings && !!pres?.id),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(([__, globalTransition, slideTransitions, pres]: any) => {
        if (!pres?.id) return;
        const payload = {
          globalTransition,
          slideTransitions: slideTransitions instanceof Map ? Object.fromEntries(slideTransitions.entries()) : slideTransitions,
        };
        this.freeSlideApi
          .setTransitionSettings(pres.id, payload)
          .pipe(first())
          .subscribe();
      });
  }
}
