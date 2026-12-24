import { ElementRef, SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LyriFitTextDirective } from '@lyri-cast/common-browser';

describe('Bible preview context fitting', () => {
  it('reserves two full lines in a narrow preview with a saved maximum of 140px', () => {
    const parent = document.createElement('div');
    const host = document.createElement('div');
    host.innerHTML = '<div data-fit-current>Word Word Word Word Word Word Word Word Word</div>';
    parent.appendChild(host);
    document.body.appendChild(parent);
    Object.defineProperty(parent, 'offsetWidth', { value: 458 });
    Object.defineProperty(parent, 'offsetHeight', { value: 170 });
    const original = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: () => ({
      font: '', measureText(word: string) {
        return { width: word.length * Number(this.font.match(/(\d+)px/)?.[1] ?? 0) / 2 };
      },
    }) });
    let frame: FrameRequestCallback = () => {};
    const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { frame = callback; return 1; });
    TestBed.configureTestingModule({ providers: [{ provide: ElementRef, useValue: new ElementRef(host) }] });
    const directive = TestBed.runInInjectionContext(() => new LyriFitTextDirective());
    directive.maxFontSize = 140;
    directive.minFontSize = 28;
    directive.virtualWidth = 1920;
    directive.virtualHeight = 1080;
    try {
      directive.fit(); frame(0);
      const withoutContext = Number.parseFloat(host.style.fontSize);
      expect(withoutContext * 1.35 * 4).toBeGreaterThan(170);
      directive.reservedLines = 2;
      directive.ngOnChanges({ reservedLines: new SimpleChange(0, 2, false) }); frame(0);
      const withContext = Number.parseFloat(host.style.fontSize);
      expect(withContext).toBeLessThan(withoutContext);
      expect(withContext * 1.35 * 4).toBeLessThanOrEqual(170);
      directive.reservedLines = 0;
      directive.ngOnChanges({ reservedLines: new SimpleChange(2, 0, false) }); frame(0);
      expect(Number.parseFloat(host.style.fontSize)).toBe(withoutContext);
    } finally {
      directive.ngOnDestroy(); raf.mockRestore(); parent.remove();
      if (original) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', original);
    }
  });
});
