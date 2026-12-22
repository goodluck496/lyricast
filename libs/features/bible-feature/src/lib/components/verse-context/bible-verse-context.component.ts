import {
  AfterViewInit,
  ElementRef,
  OnDestroy,
  signal,
  viewChild,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { ContextVerse, contextText, findContextVerse } from './verse-context';

@Component({
  selector: 'lyri-bible-verse-context',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="neighbor previous" [style.opacity]="opacityPercent() / 100" [style.visibility]="previousFitsLine() ? null : 'hidden'" aria-hidden="true">
      @if (previous() && previousClipped()) { <span class="previous-ellipsis">…</span> }
      <div #previousViewport class="previous-clip">
        <div #previousContent class="neighbor-text">
          @if (previous(); as verse) {
            <span class="verse-number">{{ verse.number }}.</span>
            <span class="neighbor-body" [innerHTML]="previousText()"></span>
          }
        </div>
      </div>
    </div>
    <div class="slide-content" data-fit-current>
      @if (text() && !multiple()) {
      <span class="verse-number">{{ number() }}.</span> }
      <span [innerHTML]="text()"></span>
    </div>
    <div #nextViewport class="neighbor next" [style.opacity]="opacityPercent() / 100" [style.visibility]="nextFitsLine() ? null : 'hidden'" aria-hidden="true">
      <div #nextContent class="neighbor-text">
        @if (next(); as verse) {
        <span class="verse-number">{{ verse.number }}.</span>
        <span [innerHTML]="nextText()"></span>
        }
      </div>
      @if (next() && nextClipped()) { <span class="ellipsis">…</span> }
    </div>
  `,
  styles: `
    :host { display: grid; grid-template-rows: minmax(0, 1fr) auto minmax(0, 1fr);
      width: 100%; height: 100%; min-height: 0; text-align: center; line-height: 1.35; }
    .slide-content { width: 100%; line-height: inherit; }
    .verse-number { color: var(--bible-verse-number-color); font-weight: 400; }
    .neighbor { min-height: 0; overflow: hidden; display: flex;
      position: relative; box-sizing: border-box; flex-direction: column; height: 100%; max-height: 1.35em; width: 100%; }
    .neighbor-text { flex: 0 0 auto; width: 100%; box-sizing: border-box; padding-inline: 1em; }
    .ellipsis { position: absolute; line-height: 1.35; }
    .previous-ellipsis { flex: 0 0 auto; }
    .previous-clip { flex: 1 1 auto; min-width: 0; overflow: hidden;
      display: flex; justify-content: flex-end; height: 1.35em; min-height: 1.35em; }
    .previous .neighbor-text { width: max-content; min-width: 100%;
      white-space: nowrap; padding-inline: 0; }
    .previous .neighbor-body { white-space: nowrap; }
    .previous .neighbor-body br { display: none; }
    .next .ellipsis { inset-inline-end: 0; top: 0; }
    .previous { justify-content: flex-end; align-self: end; flex-direction: row; align-items: flex-end;
      mask-image: linear-gradient(to right, rgb(0 0 0 / 35%), black 18%); }
    .next { justify-content: flex-start; align-self: start;
      mask-image: linear-gradient(to left, rgb(0 0 0 / 35%), black 18%); }
  `,
})
export class BibleVerseContextComponent implements AfterViewInit, OnDestroy {
  readonly enabled = input(true);
  readonly opacityPercent = input(25);
  readonly previousClipped = signal(false);
  readonly previousFitsLine = signal(true);
  readonly nextFitsLine = signal(true);
  readonly nextClipped = signal(false);
  private readonly previousViewport = viewChild<ElementRef<HTMLElement>>('previousViewport');
  private readonly previousContent = viewChild<ElementRef<HTMLElement>>('previousContent');
  private readonly nextViewport = viewChild<ElementRef<HTMLElement>>('nextViewport');
  private readonly nextContent = viewChild<ElementRef<HTMLElement>>('nextContent');
  private observer?: ResizeObserver;

  ngAfterViewInit(): void {
    if (typeof ResizeObserver === 'undefined') return;
    this.observer = new ResizeObserver(() => {
      const viewport = this.previousViewport()?.nativeElement;
      const content = this.previousContent()?.nativeElement;
      this.previousClipped.set(!!viewport && !!content && viewport.clientWidth > 0 &&
        content.offsetWidth > viewport.clientWidth + 0.5);
      this.nextClipped.set(this.isClipped(this.nextViewport(), this.nextContent()));
      this.previousFitsLine.set(this.fitsLine(viewport?.parentElement));
      this.nextFitsLine.set(this.fitsLine(this.nextViewport()?.nativeElement));
    });
    for (const element of [this.previousViewport(), this.previousContent(), this.nextViewport(), this.nextContent()]) {
      if (element) this.observer.observe(element.nativeElement);
    }
  }

  ngOnDestroy(): void { this.observer?.disconnect(); }

  private fitsLine(viewport: HTMLElement | null | undefined): boolean {
    if (!viewport) return false;
    const lineHeight = Number.parseFloat(getComputedStyle(viewport).lineHeight);
    return Number.isFinite(lineHeight) && viewport.clientHeight + 0.5 >= lineHeight;
  }

  private isClipped(viewport: ElementRef<HTMLElement> | undefined, content: ElementRef<HTMLElement> | undefined): boolean {
    return !!viewport && !!content && viewport.nativeElement.clientHeight > 0 &&
      content.nativeElement.offsetHeight > viewport.nativeElement.clientHeight + 0.5;
  }

  readonly text = input<SafeHtml | string | null>('');
  readonly verses = input<readonly ContextVerse[]>([]);
  readonly number = input(1);
  readonly bookId = input<number | null>(null);
  readonly chapterId = input<number | null>(null);
  readonly multiple = input(false);
  readonly previous = computed(() =>
    (!this.enabled() || this.multiple())
      ? undefined
      : findContextVerse(
          this.verses(),
          this.number(),
          this.bookId(),
          this.chapterId(),
          -1
        )
  );
  readonly next = computed(() =>
    (!this.enabled() || this.multiple())
      ? undefined
      : findContextVerse(
          this.verses(),
          this.number(),
          this.bookId(),
          this.chapterId(),
          1
        )
  );
  readonly previousText = computed(() => contextText(this.previous()));
  readonly nextText = computed(() => contextText(this.next()));
}
