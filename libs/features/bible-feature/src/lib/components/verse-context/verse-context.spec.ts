import { TestBed } from '@angular/core/testing';
import { BibleVerseContextComponent } from './bible-verse-context.component';
import { ContextVerse, contextText, findContextVerse } from './verse-context';

const verses: ContextVerse[] = [1, 2, 3].map((number) => ({
  number,
  bookId: 1,
  chapterId: 1,
  text: [`Verse ${number}`],
}));

describe('Bible verse context', () => {
  it('selects only immediate neighbors in the same book and chapter', () => {
    expect(findContextVerse(verses, 2, 1, 1, -1)?.number).toBe(1);
    expect(findContextVerse(verses, 2, 1, 1, 1)?.number).toBe(3);
    expect(findContextVerse(verses, 1, 1, 1, -1)).toBeUndefined();
    expect(findContextVerse(verses, 3, 1, 1, 1)).toBeUndefined();
    expect(findContextVerse(verses, 2, 1, 2, -1)).toBeUndefined();
    expect(findContextVerse(verses, 2, 2, 1, 1)).toBeUndefined();
  });
  it('supports chapter strings and casting text arrays', () => {
    expect(contextText(verses[0])).toBe('Verse 1');
    expect(contextText({ ...verses[0], text: 'Text' })).toBe('Text');
    expect(contextText(undefined)).toBe('');
  });
  it('renders neighbors separately from the text used for fitting and hides them for ranges', () => {
    const fixture = TestBed.createComponent(BibleVerseContextComponent);
    fixture.componentRef.setInput('verses', verses);
    fixture.componentRef.setInput('number', 2);
    fixture.componentRef.setInput('bookId', 1);
    fixture.componentRef.setInput('chapterId', 1);
    fixture.componentRef.setInput('text', 'Current');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-fit-current]')?.textContent).toContain(
      '2.'
    );
    expect(
      element.querySelector('[data-fit-current]')?.textContent
    ).not.toContain('Verse');
    expect(element.querySelector('.previous')?.textContent).toContain(
      'Verse 1'
    );
    expect(element.querySelector('.next')?.textContent).toContain('Verse 3');
    fixture.componentRef.setInput('multiple', true);
    fixture.detectChanges();
    expect(element.querySelector('.previous')?.textContent?.trim()).toBe('');
    expect(element.querySelector('.next')?.textContent?.trim()).toBe('');
  });
  it('updates ellipses after resizing and disables the entire context', () => {
    const originalObserver = globalThis.ResizeObserver;
    let notify = () => {};
    const disconnect = jest.fn();
    class Observer implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        notify = () => callback([], this);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect = disconnect;
    }
    globalThis.ResizeObserver = Observer;
    try {
      const fixture = TestBed.createComponent(BibleVerseContextComponent);
      fixture.componentRef.setInput('verses', verses);
      fixture.componentRef.setInput('number', 2);
      fixture.componentRef.setInput('bookId', 1);
      fixture.componentRef.setInput('chapterId', 1);
      fixture.componentRef.setInput('text', 'Current');
      fixture.detectChanges();
      const element: HTMLElement = fixture.nativeElement;
      const previous = element.querySelector('.previous-clip');
      const previousText = element.querySelector('.previous .neighbor-text');
      const next = element.querySelector('.next');
      const nextText = element.querySelector('.next .neighbor-text');
      expect(element.querySelector('.ellipsis')).toBeNull();
      Object.defineProperty(previous, 'clientWidth', { value: 300 });
      Object.defineProperty(previousText, 'offsetWidth', { value: 900 });
      Object.defineProperty(previous, 'clientHeight', { value: 30, configurable: true });
      Object.defineProperty(previousText, 'offsetHeight', { value: 30, configurable: true });
      if (next instanceof HTMLElement) next.style.lineHeight = '30px';
      Object.defineProperty(next, 'clientHeight', { value: 30, configurable: true });
      Object.defineProperty(nextText, 'offsetHeight', { value: 30, configurable: true });
      notify();
      fixture.detectChanges();
      expect(element.querySelector('.previous .previous-ellipsis')?.textContent).toBe('…');
      expect(element.querySelector('.next .ellipsis')).toBeNull();
      expect(fixture.componentInstance.nextFitsLine()).toBe(true);
      Object.defineProperty(next, 'clientHeight', { value: 15, configurable: true });
      notify();
      fixture.detectChanges();
      expect(fixture.componentInstance.nextFitsLine()).toBe(false);
      expect(next?.getAttribute('style')).toContain('visibility: hidden');
      Object.defineProperty(next, 'clientHeight', { value: 30, configurable: true });
      Object.defineProperty(nextText, 'offsetHeight', { value: 90, configurable: true });
      notify();
      fixture.detectChanges();
      expect(element.querySelector('.next .ellipsis')?.textContent).toBe('…');
      fixture.componentRef.setInput('enabled', false);
      fixture.detectChanges();
      expect(element.querySelector('.previous')?.textContent?.trim()).toBe('');
      expect(element.querySelector('.next')?.textContent?.trim()).toBe('');
      expect(element.querySelector('[data-fit-current]')?.textContent).toContain('Current');
      fixture.destroy();
      expect(disconnect).toHaveBeenCalled();
    } finally {
      globalThis.ResizeObserver = originalObserver;
    }
  });

});
