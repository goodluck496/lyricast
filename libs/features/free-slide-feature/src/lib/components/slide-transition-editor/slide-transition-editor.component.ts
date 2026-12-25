import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';

import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
} from '@angular/forms';
import { Store } from '@ngrx/store';
import {
  FreeSlideActions,
  FreeSlideActionsEnum,
  selectFreeSlideSelected,
  selectGlobalTransition,
  selectSlideTransitions,
} from '@lyri-cast/free-slide-store';
import {
  DEFAULT_TRANSITION,
  SlideTransition,
  TRANSITION_PRESETS,
  TransitionEasing,
  TransitionPreset,
  TransitionType,
} from '@lyri-cast/entities';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest, map, take } from 'rxjs';
import { ButtonDirective } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { InputNumberModule } from 'primeng/inputnumber';
import { SliderModule } from 'primeng/slider';
import { Ripple } from 'primeng/ripple';
import { SvgIconComponent } from '@lyri-cast/svg-icons';
import { ScrollPanelModule } from 'primeng/scrollpanel';
import { CheckboxModule } from 'primeng/checkbox';
import { I18nService, TranslatePipe } from '@lyri-cast/common-browser';
import { SlideTransitionPreviewComponent } from './slide-transition-preview.component';

@Component({
  selector: 'lyri-slide-transition-editor',
  standalone: true,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    ButtonDirective,
    SelectModule,
    InputNumberModule,
    SliderModule,
    Ripple,
    SvgIconComponent,
    ScrollPanelModule,
    CheckboxModule,
    SlideTransitionPreviewComponent,
    TranslatePipe,
  ],
  templateUrl: './slide-transition-editor.component.html',
  styleUrls: ['./slide-transition-editor.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlideTransitionEditorComponent {
  private readonly store = inject(Store);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);

  readonly transitionPresets = TRANSITION_PRESETS;
  get easingOptions(): { label: string; value: TransitionEasing }[] {
    return [
      { label: this.i18n.t('freeSlides.transitions.easings.linear'), value: 'linear' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeIn'), value: 'easeIn' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeOut'), value: 'easeOut' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeInOut'), value: 'easeInOut' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeInQuad'), value: 'easeInQuad' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeOutQuad'), value: 'easeOutQuad' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeInOutQuad'), value: 'easeInOutQuad' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeInCubic'), value: 'easeInCubic' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeOutCubic'), value: 'easeOutCubic' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeInOutCubic'), value: 'easeInOutCubic' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeInQuart'), value: 'easeInQuart' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeOutQuart'), value: 'easeOutQuart' },
      { label: this.i18n.t('freeSlides.transitions.easings.easeInOutQuart'), value: 'easeInOutQuart' },
    ];
  }

  transitionForm = new FormGroup(
    {
      type: new FormControl<TransitionType>('none', { nonNullable: true }),
      duration: new FormControl<number>(500, { nonNullable: true }),
      easing: new FormControl<TransitionEasing>('easeInOut', {
        nonNullable: true,
      }),
      delay: new FormControl<number>(0, { nonNullable: true }),
    },
    { updateOn: 'change' }
  );

  currentSlideId = signal<string>('');
  hasTransition = signal<boolean>(false);
  useGlobalTransition = true; // Обычное свойство для работы с ngModel

  // Вычисляемое свойство для отображения времени выполнения
  get totalDuration(): number {
    const duration = this.transitionForm.value.duration || 0;
    const delay = this.transitionForm.value.delay || 0;
    return duration + delay;
  }

  constructor() {
    // Подписываемся на глобальный переход
    this.store
      .select(selectGlobalTransition)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((transition) => {
        if (this.useGlobalTransition) {
          this.hasTransition.set(transition.type !== 'none');
          this.transitionForm.patchValue(
            {
              type: transition.type,
              duration: transition.duration,
              easing: transition.easing,
              delay: transition.delay || 0,
            },
            { emitEvent: false }
          );
        }
      });

    combineLatest([
      this.store.select(selectFreeSlideSelected),
      this.store.select(selectSlideTransitions),
    ])
      .pipe(
        map(([selectedSlide, transitions]) => {
          if (!selectedSlide) {
            return { slideId: '', transition: DEFAULT_TRANSITION };
          }

          const transition =
            transitions.get(selectedSlide.id) || DEFAULT_TRANSITION;
          return { slideId: selectedSlide.id, transition };
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ slideId, transition }) => {
        this.currentSlideId.set(slideId);

        if (!this.useGlobalTransition) {
          this.hasTransition.set(transition.type !== 'none');
          this.transitionForm.patchValue(
            {
              type: transition.type,
              duration: transition.duration,
              easing: transition.easing,
              delay: transition.delay || 0,
            },
            { emitEvent: false }
          );
        }
      });

    this.transitionForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((formValue) => {
        const type = (formValue.type || 'none') as TransitionType;
        const duration = Number(formValue.duration ?? 500);
        const easing = (formValue.easing || 'easeInOut') as TransitionEasing;
        const delay = Number(formValue.delay ?? 0);

        if (type && !Number.isNaN(duration) && easing) {
          const transition: SlideTransition = { type, duration, easing, delay };

          if (this.useGlobalTransition) {
            // Применяем глобально для всех слайдов
            this.store.dispatch(
              FreeSlideActions[FreeSlideActionsEnum.setGlobalTransition]({
                transition,
              })
            );
          } else {
            // Применяем только для текущего слайда
            const slideId = this.currentSlideId();
            if (slideId) {
              this.store.dispatch(
                FreeSlideActions[FreeSlideActionsEnum.setSlideTransition]({
                  slideId,
                  transition,
                })
              );
            }
          }
        }
      });
  }

  toggleGlobalTransition() {
    this.useGlobalTransition = !this.useGlobalTransition;

    // Перезагружаем текущий переход
    if (this.useGlobalTransition) {
      this.store
        .select(selectGlobalTransition)
        .pipe(take(1))
        .subscribe((transition) => {
          this.transitionForm.patchValue({
            type: transition.type,
            duration: transition.duration,
            easing: transition.easing,
            delay: transition.delay || 0,
          });
          // При включении глобального режима — зафиксировать глобальный переход
          this.store.dispatch(
            FreeSlideActions[FreeSlideActionsEnum.setGlobalTransition]({
              transition,
            })
          );
        });
    }
  }

  protected previewTransition(preset: TransitionPreset): SlideTransition {
    const configured = this.transitionForm.getRawValue();
    return configured.type === preset.transition.type ? configured : preset.transition;
  }

  applyPreset(preset: TransitionPreset) {
    if (this.transitionForm.controls.type.value === preset.transition.type) return;

    this.transitionForm.patchValue({
      type: preset.transition.type,
      duration: preset.transition.duration,
      easing: preset.transition.easing,
      delay: preset.transition.delay || 0,
    });
  }

  resetTransition() {
    this.transitionForm.patchValue({
      type: 'none',
      duration: 500,
      easing: 'easeInOut',
      delay: 0,
    });
  }

  protected readonly DEFAULT_TRANSITION = DEFAULT_TRANSITION;
}
