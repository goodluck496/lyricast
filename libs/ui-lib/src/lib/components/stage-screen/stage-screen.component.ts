import { AfterViewInit, OnDestroy, ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, effect, input, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@lyri-cast/common-browser';
import { fitStageContent, promoteStageContent, StagePromotion } from './stage-layout';

/** One renderer for the operator preview and physical/NDI stage screen. */
@Component({
  selector: 'lyri-stage-screen', standalone: true, imports: [TranslatePipe],
  templateUrl: './stage-screen.component.html', styleUrl: './stage-screen.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StageScreenComponent implements AfterViewInit, OnDestroy {
  readonly currentText = input<string[]>([]);
  readonly nextText = input<string[]>([]);
  readonly headerTitle = input('');
  readonly slideIndicator = input('');
  readonly clockTime = input('');
  readonly isBlackout = input(false);
  readonly operatorMessage = input<string | null>(null);
  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  private readonly virtual = viewChild<ElementRef<HTMLElement>>('virtual');
  previousText = signal<string[]>([]);
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');
  private readonly copy = viewChild<ElementRef<HTMLElement>>('copy');
  private readonly preview = viewChild<ElementRef<HTMLElement>>('preview');
  private resizeObserver?: ResizeObserver;
  private animations: Animation[] = [];
  private animationRevision = 0;
  private promotion: StagePromotion = { fromY: 0, fromHeight: 0, fromFont: 76, targetFont: 84 };
  readonly incomingText = signal<string[]>([]);
  readonly previousFont = signal(84);
  readonly transitioning = signal(false);
  private readonly incoming = viewChild<ElementRef<HTMLElement>>('incoming');
  private readonly outgoing = viewChild<ElementRef<HTMLElement>>('outgoing');
  private lastFrame = '';

  constructor() {
    let lastText: string[] = [];
    effect(() => {
      const next = this.currentText();
      if (lastText.join('\n') !== next.join('\n')) {
        const preview = this.preview()?.nativeElement;
        const copy = this.copy()?.nativeElement;
        const visiblePreview = preview?.querySelector<HTMLElement>('.stage-next__text');
        this.promotion = {
          fromY: (preview?.offsetTop ?? copy?.offsetHeight ?? 0) + 16,
          fromHeight: preview?.style.display !== 'none' ? visiblePreview?.clientHeight ?? 0 : 0,
          fromFont: parseFloat(preview?.style.fontSize ?? '') || 76,
          targetFont: 84,
        };
        this.previousFont.set(parseFloat(copy?.style.fontSize ?? '') || 84);
        this.previousText.set(lastText);
        const moving = lastText.length > 0 && next.length > 0;
        this.incomingText.set(moving ? next : []);
        this.transitioning.set(moving);
        lastText = next;
      }
    });
    afterRenderEffect(() => {
      const current = this.currentText();
      this.nextText();
      const key = current.join('\n');
      const changed = key !== this.lastFrame;
      this.updateViewport();
      this.fitContent();
      if (changed) {
        const revision = ++this.animationRevision;
        this.animations.forEach(animation => animation.cancel());
        const incoming = this.incoming()?.nativeElement;
        const copy = this.copy()?.nativeElement;
        if (incoming && current.length && this.previousText().length) {
          this.animations = promoteStageContent(incoming, this.outgoing()?.nativeElement, {
            ...this.promotion, targetFont: parseFloat(copy?.style.fontSize ?? '') || 84,
          });
          if (this.animations.length) {
            void Promise.all(this.animations.map(animation => animation.finished)).then(() => {
              if (revision !== this.animationRevision) return;
              this.previousText.set([]); this.incomingText.set([]); this.transitioning.set(false);
              this.animations.forEach(animation => animation.cancel());
              this.animations = [];
            }).catch(() => {});
          } else {
            this.previousText.set([]); this.incomingText.set([]); this.transitioning.set(false);
          }
        } else {
          this.previousText.set([]); this.incomingText.set([]); this.transitioning.set(false);
        }
        this.lastFrame = key;
      }
    });
  }

  private fitContent(): void {
    const body = this.body()?.nativeElement;
    const copy = this.copy()?.nativeElement;
    const preview = this.preview()?.nativeElement;
    if (!body || !copy || !preview || !body.clientHeight) return;
    fitStageContent(body, copy, preview, this.nextText().length > 0);
  }


  private updateViewport(): void {
    const viewport = this.viewport()?.nativeElement;
    const virtual = this.virtual()?.nativeElement;
    if (!viewport || !virtual || !viewport.clientWidth || !viewport.clientHeight) return;
    const scale = Math.min(viewport.clientWidth / 1920, viewport.clientHeight / 1080);
    virtual.style.left = `${(viewport.clientWidth - 1920 * scale) / 2}px`;
    virtual.style.top = `${(viewport.clientHeight - 1080 * scale) / 2}px`;
    virtual.style.transform = `scale(${scale})`;
  }
  ngAfterViewInit(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => { this.updateViewport(); this.fitContent(); });
      const viewport = this.viewport()?.nativeElement;
      if (viewport) this.resizeObserver.observe(viewport);
    }
    this.updateViewport(); this.fitContent();
  }
  ngOnDestroy(): void { ++this.animationRevision; this.resizeObserver?.disconnect(); this.animations.forEach(animation => animation.cancel()); }
}
