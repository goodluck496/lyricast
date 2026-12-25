import { FreeSlideActions, FreeSlideActionsEnum } from '@lyri-cast/free-slide-store';
import { presenterCommand } from '@lyri-cast/common-browser';
import { FreeSlideComponent } from './free-slide.component';

jest.mock('@lyri-cast/form', () => ({
  AssetStorageService: class {}, BrushNode: class {}, ShapeNode: class {}, TextNode: class {},
  PixiSlideEditorV2Component: class {},
}));
jest.mock('../../components/free-slide-sidebar/free-slide-sidebar.component', () => ({
  FreeSlideSidebarComponent: class {},
}));

const context = { castingStarted: false, process: null, navigate: null };

function page(active: boolean) {
  return {
    isActivePage: () => active,
    onNavigateByKeyboard: jest.fn(),
    onStartCastingByKeyboard: jest.fn(),
    store: { dispatch: jest.fn() },
  };
}

describe('Free slide presenter keys', () => {
  it.each([
    ['ArrowLeft', 'prev'], ['ArrowUp', 'prev'], ['ArrowRight', 'next'],
    ['ArrowDown', 'next'], ['PageUp', 'prev'], ['PageDown', 'next'],
  ])('navigates with %s and prevents native scrolling immediately', (key, direction) => {
    const target = page(true);
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    FreeSlideComponent.prototype.onPresenterKey.call(target, event, context);
    expect(target.onNavigateByKeyboard).toHaveBeenCalledWith(direction, context);
    expect(event.defaultPrevented).toBe(true);
  });

  it.each(['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'])('%s passes a cached editor to the active song or Bible handler', key => {
    const cached = page(false);
    const activeHandler = jest.fn();
    const cachedListener = (event: KeyboardEvent) => FreeSlideComponent.prototype.onPresenterKey.call(cached, event, context);
    const activeListener = (event: KeyboardEvent) => {
      const command = presenterCommand(event);
      if (command) activeHandler(command);
    };
    window.addEventListener('keydown', cachedListener);
    window.addEventListener('keydown', activeListener);
    try {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
      document.body.dispatchEvent(event);
      expect(activeHandler).toHaveBeenCalledWith(key === 'ArrowLeft' || key === 'ArrowUp' ? 'prev' : 'next');
      expect(cached.onNavigateByKeyboard).not.toHaveBeenCalled();
      expect(event.defaultPrevented).toBe(false);
    } finally {
      window.removeEventListener('keydown', cachedListener);
      window.removeEventListener('keydown', activeListener);
    }
  });

  it('preserves arrows in text fields and ignores modifiers and already handled events', () => {
    const target = page(true);
    const input = document.createElement('input');
    const editing = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
    input.dispatchEvent(editing);
    const handled = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    handled.preventDefault();
    for (const event of [editing, handled, new KeyboardEvent('keydown', { key: 'ArrowUp', ctrlKey: true })]) {
      FreeSlideComponent.prototype.onPresenterKey.call(target, event, context);
    }
    expect(target.onNavigateByKeyboard).not.toHaveBeenCalled();
    expect(editing.defaultPrevented).toBe(false);
  });
  it('records the newly clicked slide before an old slide finishes saving', () => {
    const slide = { id: 'two', index: 1, name: 'Two', content: '{}', previewAssetId: '', groupId: 0, createdAt: 0 };
    const target = {
      selectionVersion: 0, loadedSlideId: 'five', currentSlideId: 'five', pixiEditor: {},
      onSaveSlide: jest.fn(() => new Promise<void>(() => undefined)), store: { dispatch: jest.fn() },
    };
    void FreeSlideComponent.prototype.onSelectSlide.call(target, slide);
    expect(target.store.dispatch).toHaveBeenCalledWith(FreeSlideActions[FreeSlideActionsEnum.selectSlide](slide));
    expect(target.onSaveSlide).toHaveBeenCalledWith({ isNavigatingAway: true, slideId: 'five' });
  });

});
