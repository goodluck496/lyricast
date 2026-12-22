import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { NgStyle } from '@angular/common';
import {
  CastingAppearance,
  CastingAppearanceService,
  DEFAULT_CASTING_APPEARANCE,
} from '@lyri-cast/common-browser';
import { PixiSongRenderer } from './pixi-song-renderer.service';

@Component({
  selector: 'lyri-pixi-song-player',
  standalone: true,
  imports: [NgStyle],
  providers: [PixiSongRenderer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div
    class="surface"
    [ngStyle]="appearanceService.getBackgroundStyles(appearance())"
  >
    <div #canvasHost class="canvas-host"></div>
    @if (renderer.error()) {
    <div class="error">{{ renderer.error() }}</div>
    } @if (metrics()) {
    <span class="metrics">Pixi · подготовка {{ renderer.renderMs() }} мс</span>
    }
  </div>`,
  styles: `:host { display:block;width:100%;height:100%;min-height:0; }
    .surface { position:relative;width:100%;height:100%;background-size:cover;background-position:center;overflow:hidden; }
    .canvas-host { position:absolute;inset:0; }
    .error { position:absolute;inset:0;display:grid;place-items:center;color:#fff;background:#381818;padding:16px; }
    .metrics { position:absolute;right:8px;bottom:4px;font-size:10px;color:#aaa;pointer-events:none; }`,
})
export class PixiSongPlayerComponent implements AfterViewInit, OnDestroy {
  readonly songNumber = input<number | null>(null);
  readonly progress = input(0);
  readonly sequenceKey = input('');
  readonly slideIndex = input<number | null>(null);
  readonly text = input('');
  readonly title = input('');
  readonly appearance = input<CastingAppearance>(DEFAULT_CASTING_APPEARANCE);
  readonly metrics = input(false);
  readonly renderer = inject(PixiSongRenderer);
  readonly appearanceService = inject(CastingAppearanceService);
  private readonly host =
    viewChild.required<ElementRef<HTMLElement>>('canvasHost');
  constructor() {
    effect(() =>
      this.renderer.request(this.text(), this.title(), this.appearance(), this.slideIndex(), this.sequenceKey(), this.songNumber(), this.progress())
    );
  }
  initialization: Promise<void> = Promise.resolve();
  ngAfterViewInit(): void {
    this.initialization = this.renderer.mount(this.host().nativeElement);
  }
  ngOnDestroy(): void {
    this.renderer.destroy();
  }
}
