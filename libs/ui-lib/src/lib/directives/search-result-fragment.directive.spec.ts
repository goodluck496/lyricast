import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SearchResultFragmentDirective } from './search-result-fragment.directive';

class MockResizeObserver {
  static instances: MockResizeObserver[] = [];
  readonly observed: Element[] = [];
  disconnected = false;

  constructor(private readonly callback: ResizeObserverCallback) {
    MockResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  unobserve(): void {
    // no-op
  }

  disconnect(): void {
    this.disconnected = true;
  }

  trigger(width: number): void {
    const entry: ResizeObserverEntry = {
      target: this.observed[0],
      contentRect: {
        width,
        height: 24,
        top: 0,
        left: 0,
        bottom: 24,
        right: width,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      },
      borderBoxSize: [],
      contentBoxSize: [],
      devicePixelContentBoxSize: [],
    };
    this.callback([entry], this);
  }
}

@Component({
  standalone: true,
  imports: [SearchResultFragmentDirective],
  template: `
    <div
      class="fragment-host"
      [lyriSearchResultFragment]="text()"
      [search]="search()"
      [mode]="mode()"
    ></div>
  `,
})
class TestHostComponent {
  text = signal('');
  search = signal('');
  mode = signal<'song' | 'bible'>('song');
}

describe('SearchResultFragmentDirective', () => {
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    MockResizeObserver.instances = [];
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: MockResizeObserver,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: originalResizeObserver,
    });
  });

  it('подбирает фрагмент под узкую ширину и восстанавливает контекст при расширении', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    const longText =
      'Очень длинное вступление в самом начале строки, которое не помещается в узкую ячейку, а в самом конце — Спаситель!';
    fixture.componentInstance.text.set(longText);
    fixture.componentInstance.search.set('Спаситель');
    fixture.detectChanges();

    const hostEl = fixture.nativeElement.querySelector('.fragment-host');
    expect(hostEl).toBeTruthy();

    const observer = MockResizeObserver.instances[0];
    expect(observer).toBeDefined();

    // Узкая колонка (~200px => ~24 символа при fallback 8px/символ)
    observer.trigger(200);
    const narrowText = hostEl.textContent ?? '';
    expect(narrowText.startsWith('…')).toBe(true);
    expect(narrowText).not.toContain('Очень длинное вступление');
    expect(hostEl.querySelector('.highlighted-text')?.textContent).toBe(
      'Спаситель'
    );

    // Расширение колонки до 1400px => весь текст помещается без многоточий
    observer.trigger(1400);
    expect(hostEl.textContent).toBe(longText);
    expect(hostEl.querySelector('.highlighted-text')?.textContent).toBe(
      'Спаситель'
    );
  });

  it('если само совпадение шире ячейки, оставляет видимой его часть с многоточием', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.componentInstance.text.set(
      'Префикс ОченьДлинноеСловоКотороеНеВлезаетВЯчейку суффикс'
    );
    fixture.componentInstance.search.set(
      'ОченьДлинноеСловоКотороеНеВлезаетВЯчейку'
    );
    fixture.detectChanges();

    const hostEl = fixture.nativeElement.querySelector('.fragment-host');
    const observer = MockResizeObserver.instances[0];

    observer.trigger(80);
    const visible = hostEl.textContent ?? '';
    expect(visible.startsWith('…')).toBe(true);
    expect(visible.endsWith('…')).toBe(true);
    expect(visible.length).toBeLessThan(20);
    expect(
      hostEl.querySelector('.highlighted-text')?.textContent?.startsWith('Очень')
    ).toBe(true);
  });

  it('обновляет фрагмент при смене элемента (переиспользование строки) и отписывается от ResizeObserver при destroy', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.componentInstance.mode.set('bible');
    fixture.componentInstance.text.set(
      'Ибо всё, что написано прежде, написано нам в наставление.'
    );
    fixture.componentInstance.search.set('все');
    fixture.detectChanges();

    const hostEl = fixture.nativeElement.querySelector('.fragment-host');
    const observer = MockResizeObserver.instances[0];
    observer.trigger(800);
    expect(hostEl.querySelector('.highlighted-text')?.textContent).toBe('всё');

    fixture.componentInstance.text.set('Второе сообщение со словом благодать');
    fixture.componentInstance.search.set('благодать');
    fixture.detectChanges();
    observer.trigger(800);
    expect(hostEl.querySelector('.highlighted-text')?.textContent).toBe(
      'благодать'
    );

    fixture.destroy();
    expect(observer.disconnected).toBe(true);
  });
});
