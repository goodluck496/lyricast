import { BibleVerse } from '@lyri-cast/entities';
import { BiblePageComponent } from './bible-page.component';
import { BibleCastingComponent } from '../casting/bible-casting.component';

jest.mock('@lyri-cast/form', () => ({
  DashBoxComponent: class {}, ListBoxComponent: class {},
  DashBoxTemplates: {}, ListBoxTemplates: {},
}));

const verse: BibleVerse = {
  contentType: 'line', bookId: 1, chapterId: 1, number: 2,
  text: 'Verse', path: ['1', '1', '2'],
};

describe('Bible presenter keys', () => {
  function page(active = true) {
    return {
      isActivePage: () => active,
      onNavigateSlide: jest.fn(), onStartCasting: jest.fn(), onPauseCasting: jest.fn(),
    };
  }

  it.each([
    ['PageDown', 'next'], ['PageUp', 'prev'], ['ArrowRight', 'next'],
    ['ArrowLeft', 'prev'], ['ArrowDown', 'next'], ['ArrowUp', 'prev'], ['Tab', 'next'],
  ])('handles %s immediately without native scrolling', (key, direction) => {
    const target = page();
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    BiblePageComponent.prototype.onPresenterKey.call(target, event, false, verse);
    expect(target.onNavigateSlide).toHaveBeenCalledWith(direction, verse);
    expect(event.defaultPrevented).toBe(true);
  });

  it('preserves Enter/start and Escape/pause', () => {
    const target = page();
    BiblePageComponent.prototype.onPresenterKey.call(target, new KeyboardEvent('keydown', { key: 'Enter' }), false, verse);
    BiblePageComponent.prototype.onPresenterKey.call(target, new KeyboardEvent('keydown', { key: 'Escape' }), false, verse);
    expect(target.onStartCasting).toHaveBeenCalledTimes(1);
    expect(target.onPauseCasting).toHaveBeenCalledTimes(1);
  });

  it('ignores loading, missing verses, inactive routes, text fields and repeated events', () => {
    const target = page();
    const event = new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true });
    BiblePageComponent.prototype.onPresenterKey.call(target, event, true, verse);
    BiblePageComponent.prototype.onPresenterKey.call(target, event, false, null);
    const inactive = page(false);
    BiblePageComponent.prototype.onPresenterKey.call(inactive, event, false, verse);
    const input = document.createElement('input');
    const editing = new KeyboardEvent('keydown', { key: 'PageDown', cancelable: true });
    input.dispatchEvent(editing);
    BiblePageComponent.prototype.onPresenterKey.call(target, editing, false, verse);
    BiblePageComponent.prototype.onPresenterKey.call(target,
      new KeyboardEvent('keydown', { key: 'PageDown', repeat: true }), false, verse);
    expect(target.onNavigateSlide).not.toHaveBeenCalled();
    expect(inactive.onNavigateSlide).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
    expect(editing.defaultPrevented).toBe(false);
  });

  it.each([['PageDown', 'next'], ['PageUp', 'prev']])('supports %s when the casting window has focus', (key, direction) => {
    const target = { deckRef: {}, showingContent: () => true, navigateLocalVerse: jest.fn() };
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    BibleCastingComponent.prototype.keydownHandler.call(target, event);
    expect(target.navigateLocalVerse).toHaveBeenCalledWith(direction);
    expect(event.defaultPrevented).toBe(true);
  });
});
