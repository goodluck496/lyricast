import {
  DestroyRef,
  Directive,
  ElementRef,
  effect,
  inject,
  input,
} from '@angular/core';
import {
  computeSliceWindow,
  HighlightMode,
  locateHighlightMatch,
  renderPlainFragmentToElement,
} from '../pipes/highlighter.pipe';

const FALLBACK_MAX_CHARS = 120;
const FALLBACK_CHAR_WIDTH_PX = 8;
const HIGHLIGHT_SAFETY_MARGIN_PX = 4;

let sharedMeasureContext: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (sharedMeasureContext !== undefined) {
    return sharedMeasureContext;
  }

  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
    sharedMeasureContext = null;
    return null;
  }

  try {
    const canvas = document.createElement('canvas');
    sharedMeasureContext = canvas.getContext('2d');
  } catch {
    sharedMeasureContext = null;
  }

  return sharedMeasureContext;
}

function buildElementFont(element: HTMLElement): string {
  const style = window.getComputedStyle(element);
  if (style.font && style.font.trim().length > 0) {
    return style.font;
  }

  const fontWeight = style.fontWeight || '400';
  const fontSize = style.fontSize || '14px';
  const fontFamily = style.fontFamily || 'sans-serif';
  return `${fontWeight} ${fontSize} ${fontFamily}`;
}

function measureTextWidth(text: string, font: string): number {
  const ctx = getMeasureContext();
  if (ctx) {
    ctx.font = font;
    const width = ctx.measureText(text).width;
    if (Number.isFinite(width) && width > 0) {
      return width;
    }
  }

  return text.length * FALLBACK_CHAR_WIDTH_PX;
}

@Directive({
  selector: '[lyriSearchResultFragment]',
  standalone: true,
})
export class SearchResultFragmentDirective {
  private readonly elRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly text = input<string>('', { alias: 'lyriSearchResultFragment' });
  readonly search = input<string>('');
  readonly mode = input<HighlightMode>('song');
  readonly htmlClass = input<string>('highlighted-text');

  private resizeObserver: ResizeObserver | null = null;
  private lastObservedWidth = -1;

  constructor() {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        const entryWidth = entries[0]?.contentRect?.width;
        const width =
          typeof entryWidth === 'number'
            ? Math.floor(entryWidth)
            : this.elRef.nativeElement.clientWidth;

        if (width !== this.lastObservedWidth) {
          this.lastObservedWidth = width;
          this.render(width);
        }
      });

      this.resizeObserver.observe(this.elRef.nativeElement);
      this.destroyRef.onDestroy(() => {
        this.resizeObserver?.disconnect();
        this.resizeObserver = null;
      });
    }

    effect(() => {
      // Track signal inputs so virtual-scroll recycling and query updates re-render
      this.text();
      this.search();
      this.mode();
      this.htmlClass();
      this.render();
    });
  }

  private render(explicitWidth?: number): void {
    const element = this.elRef.nativeElement;
    const plainText = this.text() ?? '';
    const query = this.search() ?? '';
    const mode = this.mode();
    const htmlClass = this.htmlClass();

    if (!plainText) {
      element.textContent = '';
      return;
    }

    const plan = locateHighlightMatch(plainText, query, mode);
    if (!plan) {
      element.textContent = plainText;
      return;
    }

    const rawWidth =
      typeof explicitWidth === 'number' ? explicitWidth : element.clientWidth;
    const availableWidth = rawWidth - HIGHLIGHT_SAFETY_MARGIN_PX;

    if (availableWidth <= 0) {
      const { sliceStart, sliceEnd } = computeSliceWindow(
        plainText.length,
        plan.matchStart,
        plan.matchEnd,
        FALLBACK_MAX_CHARS
      );
      renderPlainFragmentToElement(
        element,
        plainText,
        sliceStart,
        sliceEnd,
        plan.highlightRegex,
        htmlClass
      );
      return;
    }

    const font = buildElementFont(element);
    const measure = (sample: string) => measureTextWidth(sample, font);

    if (measure(plainText) <= availableWidth) {
      renderPlainFragmentToElement(
        element,
        plainText,
        0,
        plainText.length,
        plan.highlightRegex,
        htmlClass
      );
      return;
    }

    const { sliceStart, sliceEnd, matchTruncated } = this.fitWindowToWidth(
      plainText,
      plan.matchStart,
      plan.matchEnd,
      availableWidth,
      measure
    );

    if (matchTruncated) {
      this.renderTruncatedMatch(
        element,
        plainText,
        sliceStart,
        sliceEnd,
        htmlClass
      );
      return;
    }

    renderPlainFragmentToElement(
      element,
      plainText,
      sliceStart,
      sliceEnd,
      plan.highlightRegex,
      htmlClass
    );
  }

  private renderTruncatedMatch(
    target: HTMLElement,
    plainText: string,
    sliceStart: number,
    sliceEnd: number,
    htmlClass: string
  ): void {
    target.textContent = '';

    if (sliceStart > 0) {
      target.appendChild(document.createTextNode('…'));
    }

    const span = document.createElement('span');
    span.className = htmlClass;
    span.textContent = plainText.slice(sliceStart, sliceEnd);
    target.appendChild(span);

    if (sliceEnd < plainText.length) {
      target.appendChild(document.createTextNode('…'));
    }
  }

  private fitWindowToWidth(
    plainText: string,
    matchStart: number,
    matchEnd: number,
    availableWidth: number,
    measure: (sample: string) => number
  ): { sliceStart: number; sliceEnd: number; matchTruncated: boolean } {
    const matchLen = Math.max(1, matchEnd - matchStart);
    const hasLeft = matchStart > 0;
    const hasRight = matchEnd < plainText.length;

    const matchSample = `${hasLeft ? '…' : ''}${plainText.slice(matchStart, matchEnd)}${hasRight ? '…' : ''}`;
    if (measure(matchSample) > availableWidth) {
      let low = 1;
      let high = matchLen;
      let bestLen = 1;

      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const end = matchStart + mid;
        const candidate = `${hasLeft ? '…' : ''}${plainText.slice(matchStart, end)}${end < plainText.length ? '…' : ''}`;
        if (measure(candidate) <= availableWidth) {
          bestLen = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      return {
        sliceStart: matchStart,
        sliceEnd: Math.min(plainText.length, matchStart + bestLen),
        matchTruncated: true,
      };
    }

    let low = matchLen;
    let high = plainText.length;
    let bestWindow = { sliceStart: matchStart, sliceEnd: matchEnd };

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const windowBounds = computeSliceWindow(
        plainText.length,
        matchStart,
        matchEnd,
        mid
      );
      const candidate = `${windowBounds.sliceStart > 0 ? '…' : ''}${plainText.slice(windowBounds.sliceStart, windowBounds.sliceEnd)}${windowBounds.sliceEnd < plainText.length ? '…' : ''}`;

      if (measure(candidate) <= availableWidth) {
        bestWindow = windowBounds;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }

    return {
      ...bestWindow,
      matchTruncated: false,
    };
  }
}
