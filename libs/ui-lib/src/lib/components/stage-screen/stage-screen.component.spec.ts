import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { I18nService } from '@lyri-cast/common-browser';
import { StageScreenComponent } from './stage-screen.component';
import { fitStageContent, promoteStageContent } from './stage-layout';

describe('Shared operator/stage renderer', () => {
  it('uses identical content, order and structure in preview and output', () => {
    TestBed.configureTestingModule({ imports: [StageScreenComponent], providers: [
      { provide: I18nService, useValue: { language: signal('en'), t: (key: string) => key } },
    ] });
    const preview = TestBed.createComponent(StageScreenComponent);
    const output = TestBed.createComponent(StageScreenComponent);
    for (const fixture of [preview, output]) {
      fixture.componentRef.setInput('currentText', ['Current A', 'Current B']);
      fixture.componentRef.setInput('nextText', ['Next A', 'Next B', 'Next C']);
      fixture.componentRef.setInput('headerTitle', 'Fixture');
      fixture.componentRef.setInput('clockTime', '12:00');
      fixture.detectChanges();
    }
    const view = (element: HTMLElement) => ({
      current: element.querySelector('.stage-current')?.textContent,
      next: element.querySelector('.stage-next__text')?.textContent,
      header: element.querySelector('.stage-header')?.textContent,
    });
    expect(view(preview.nativeElement)).toEqual(view(output.nativeElement));
    expect(view(output.nativeElement).current).toBe('Current A\nCurrent B');
    expect(output.nativeElement.querySelector('.stage-next')).not.toBeNull();
    preview.destroy(); output.destroy();
  });

  it('keeps preview text close to the current font size while limiting it to two visual lines', () => {
    const body = document.createElement('div'), copy = document.createElement('div'), preview = document.createElement('div');
    Object.defineProperties(body, { clientHeight: { value: 980 }, clientWidth: { value: 1844 } });
    Object.defineProperties(copy, {
      scrollHeight: { get: () => Math.ceil((parseFloat(copy.style.fontSize) || 84) * 4.8) },
      scrollWidth: { value: 1800 },
    });
    fitStageContent(body, copy, preview, true);
    const withPreview = parseFloat(copy.style.fontSize);
    expect(withPreview).toBeGreaterThan(96);
    expect(parseFloat(preview.style.fontSize) / parseFloat(copy.style.fontSize)).toBeCloseTo(.9);
    expect(preview.style.getPropertyValue('--preview-lines')).toBe('2');
    expect(copy.scrollHeight + 32 + parseFloat(preview.style.getPropertyValue('--preview-height'))).toBeLessThanOrEqual(980);
    fitStageContent(body, copy, preview, false);
    expect(parseFloat(copy.style.fontSize)).toBeGreaterThan(withPreview);
    expect(preview.style.display).toBe('none');
  });

  it('grows the visible preview into the full verse while fading the old verse separately', () => {
    const incoming = document.createElement('div'), outgoing = document.createElement('div');
    const move = jest.fn(() => ({ finished: Promise.resolve(), cancel: jest.fn() }));
    const fade = jest.fn(() => ({ finished: Promise.resolve(), cancel: jest.fn() }));
    Object.defineProperty(incoming, 'animate', { value: move });
    Object.defineProperty(outgoing, 'animate', { value: fade });
    expect(promoteStageContent(incoming, outgoing, { fromY: 440, fromHeight: 180, fromFont: 76, targetFont: 84 })).toHaveLength(2);
    expect(move).toHaveBeenCalledWith([
      expect.objectContaining({ transform: 'translateY(440px)', fontSize: '76px', clipPath: 'inset(0px 0px calc(100% - 180px) 0px)' }),
      expect.objectContaining({ transform: 'translateY(0)', fontSize: '84px', clipPath: 'inset(0px 0px 0px 0px)' }),
    ], expect.objectContaining({ duration: 500 }));
    expect(fade).toHaveBeenCalledWith([{ opacity: 1 }, { opacity: 0 }], expect.objectContaining({ duration: 420 }));
  });
});
