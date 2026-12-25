import { CheckboxModule } from 'primeng/checkbox';
import { SONG_TRANSITION_GROUPS, songTransitionGroup, songTransitionInverted, resolveSongTransition } from './song-transition-groups';
import { PrimeTemplate } from 'primeng/api';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectModule } from 'primeng/select';
import { InputNumberModule } from 'primeng/inputnumber';
import { SlideTransitionPreviewComponent } from '@lyri-cast/ui-lib/slide-transition-preview';
import { CASTING_APPEARANCE_UPDATE_EVENT, CastingAppearanceService, BridgeService, I18nService, TranslatePipe } from '@lyri-cast/common-browser';
import { SlideTransition, TransitionPreset, TransitionType } from '@lyri-cast/entities';

@Component({ selector: 'lyri-pixi-song-controls', standalone: true,
  imports: [PrimeTemplate, FormsModule, SelectModule, InputNumberModule, SlideTransitionPreviewComponent, CheckboxModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="controls">
    <label for="song-section-font-size">{{ 'songs.sectionFontSize' | translate }}</label>
    <p-inputNumber inputId="song-section-font-size" [ngModel]="sectionFontSize()"
      (ngModelChange)="setSectionFontSize($event)" [min]="20" [max]="120" [step]="2"
      suffix=" px" [showButtons]="true" />
    <span>{{ 'songs.transitions' | translate }}</span>
    <lyri-slide-transition-preview #preview />
    <div class="effect-row">
    <p-select [options]="presets()" optionLabel="name" optionValue="value" appendTo="body"
      [ngModel]="selectedGroup()" (ngModelChange)="select($event)"
      (onHide)="preview.clear()" [ariaLabel]="'songs.pixiTransitionAria' | translate">
      <ng-template pTemplate="selectedItem" let-preset><span>{{ preset.name }}</span></ng-template>
      <ng-template pTemplate="item" let-preset>
        <div class="preset" (pointerenter)="preview.show(previewTransition(preset), target)"
          (pointerleave)="preview.hide(target)" (focusin)="preview.show(previewTransition(preset), target)"
          (focusout)="preview.hide(target)">
          <span #target class="preview" aria-hidden="true"></span>
          <span class="name">{{ preset.name }}<small>{{ previewTransition(preset).duration }} {{ 'common.ms' | translate }}</small></span>
        </div>
      </ng-template>
    </p-select>
    <label class="invert"><p-checkbox [binary]="true" [ngModel]="inverted()"
      (ngModelChange)="setInverted($event)" [ariaLabel]="'songs.invertAria' | translate" />{{ 'songs.invert' | translate }}</label>
    </div>
    <p-inputNumber [ngModel]="transition().duration" (ngModelChange)="setDuration($event)"
      [min]="0" [max]="2000" [step]="50" [suffix]="' ' + ('common.ms' | translate)" [showButtons]="true" [ariaLabel]="'songs.transitionDurationAria' | translate" />
  </div>`,
  styles: `.controls { display:grid;gap:8px;padding:8px 12px;font-size:12px; }
    .effect-row { display:flex;align-items:center;gap:10px; }
    .effect-row p-select { flex:1;min-width:0; }
    .invert { display:flex;align-items:center;gap:6px;font-size:11px;cursor:pointer; }
    .preset { display:flex;align-items:center;gap:12px;width:100%;min-width:240px;padding:4px; }
    .preview { display:block;flex:0 0 112px;width:112px;height:63px;overflow:hidden;
      border-radius:4px;background:linear-gradient(135deg,#173654,#174d3d); }
    .name { display:grid;gap:6px; } small { opacity:.65; }`,
})
export class PixiSongControlsComponent {
  private readonly appearance = inject(CastingAppearanceService);
  private readonly bridge = inject(BridgeService);
  private readonly i18n = inject(I18nService);
  readonly presets = computed(() => {
    this.i18n.language();
    return SONG_TRANSITION_GROUPS.map((group) => ({
      ...group,
      name: this.i18n.t(group.labelKey),
    }));
  });
  readonly sectionFontSize = computed(() => this.appearance.appearance().songSectionFontSize ?? 64);
  setSectionFontSize(size: number | null): void {
    if (size === null) return;
    this.bridge.send(CASTING_APPEARANCE_UPDATE_EVENT, this.appearance.update({ songSectionFontSize: size }));
  }
  readonly selectedGroup = computed(() => songTransitionGroup(this.transition().type)?.value ?? this.transition().type);
  readonly inverted = computed(() => songTransitionInverted(this.transition().type, this.appearance.appearance().songTransitionInverted));
  readonly transition = computed<SlideTransition>(() => this.appearance.appearance().songTransition ??
    { type: 'fade', duration: 350, easing: 'easeInOut' });
  previewTransition(preset: TransitionPreset): SlideTransition {
    const transition = this.selectedGroup() === preset.transition.type ? { ...this.transition(), type: preset.transition.type } : preset.transition;
    return resolveSongTransition(transition, this.inverted(), 'next');
  }
  select(type: TransitionType): void {
    const preset = this.presets().find(item => item.transition.type === type);
    if (preset) this.update({ ...preset.transition, duration: this.transition().duration });
  }
  setDuration(duration: number): void {
    this.update({ ...this.transition(), duration: Math.max(0, Math.min(2000, duration)) });
  }
  setInverted(inverted: boolean): void {
    this.update({ ...this.transition(), type: this.selectedGroup() }, inverted);
  }
  private update(songTransition: SlideTransition, songTransitionInverted = this.inverted()): void {
    this.bridge.send(CASTING_APPEARANCE_UPDATE_EVENT, this.appearance.update({ songTransition, songTransitionInverted }));
  }
}
