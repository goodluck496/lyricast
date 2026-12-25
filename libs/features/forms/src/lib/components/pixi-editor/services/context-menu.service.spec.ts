import {
  AppLanguage,
  SUPPORTED_APP_LANGUAGES,
  TRANSLATIONS,
} from '@lyri-cast/common-browser';
import {
  ContextMenuService,
  ContextMenuTranslateFn,
  ContextMenuTranslationKey,
  EditorStateLike,
} from './context-menu.service';

function rectangle(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height,
    toJSON: () => ({ x, y, width, height }) };
}

function createTranslator(getLanguage: () => AppLanguage): ContextMenuTranslateFn {
  return (key: ContextMenuTranslationKey): string => {
    const [, section, leaf] = key.split('.');
    const pixi = TRANSLATIONS[getLanguage()].pixiEditor;
    if (section === 'contextMenu') {
      const entries: Readonly<Record<string, string>> = pixi.contextMenu;
      return entries[leaf] ?? key;
    }
    if (section === 'urlDialog') {
      const entries: Readonly<Record<string, string>> = pixi.urlDialog;
      return entries[leaf] ?? key;
    }
    return key;
  };
}

function flushMicrotasks(): Promise<void> {
  return Promise.resolve().then(() => Promise.resolve());
}

describe('Editor context menu placement and localization', () => {
  let host: HTMLDivElement;
  let service: ContextMenuService;
  let activeLanguage: AppLanguage;
  let state: EditorStateLike;
  const bus = { emit: jest.fn() };

  beforeEach(() => {
    activeLanguage = 'ru';
    state = { selectedIds: ['block'], nodes: { block: { id: 'block', type: 'shape' } } };
    host = document.createElement('div');
    document.body.appendChild(host);
    jest.spyOn(host, 'getBoundingClientRect').mockReturnValue(rectangle(100, 50, 500, 400));
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
    service = new ContextMenuService(
      host,
      bus,
      { snapshot: selector => selector(state) },
      createTranslator(() => activeLanguage)
    );
    bus.emit.mockClear();
  });

  afterEach(() => {
    service?.destroy();
    host.remove();
    document.querySelectorAll('[data-lyricast-dialog="true"]').forEach(el => el.remove());
    jest.restoreAllMocks();
  });

  function menu(): HTMLElement {
    const element = host.querySelector('.ctx-menu');
    if (!(element instanceof HTMLElement)) throw new Error('Menu was not opened');
    return element;
  }

  function menuLabels(): string[] {
    return Array.from(menu().children)
      .map(el => el.textContent ?? '')
      .filter(text => text.length > 0);
  }

  function clickMenuItem(label: string): void {
    const item = Array.from(menu().children).find(el => el.textContent === label);
    if (!(item instanceof HTMLElement)) {
      throw new Error(`Menu item "${label}" not found. Available: ${menuLabels().join(', ')}`);
    }
    item.click();
  }

  function urlDialog(): {
    overlay: HTMLElement;
    title: HTMLElement;
    input: HTMLInputElement;
    cancel: HTMLButtonElement;
    confirm: HTMLButtonElement;
  } {
    const overlay = document.querySelector('[data-lyricast-dialog="true"]');
    if (!(overlay instanceof HTMLElement)) throw new Error('URL dialog was not opened');
    const panel = overlay.firstElementChild;
    if (!(panel instanceof HTMLElement)) throw new Error('URL dialog panel missing');
    const title = panel.children[0];
    const input = panel.children[1];
    const buttons = panel.querySelectorAll('button');
    if (
      !(title instanceof HTMLElement) ||
      !(input instanceof HTMLInputElement) ||
      buttons.length < 2
    ) {
      throw new Error('URL dialog structure invalid');
    }
    return {
      overlay,
      title,
      input,
      cancel: buttons[0],
      confirm: buttons[1],
    };
  }

  it('flips above and left near the bottom-right corner of the editor', () => {
    service.open(580, 430);
    expect(menu().style.left).toBe('280px');
    expect(menu().style.top).toBe('80px');
    expect(menu().style.visibility).toBe('visible');
  });

  it('keeps the normal opening direction when there is enough space', () => {
    service.open(112, 62);
    expect(menu().style.left).toBe('12px');
    expect(menu().style.top).toBe('12px');
  });

  it('also respects the clipping rectangle of an enclosing editor panel', () => {
    const panel = document.createElement('div');
    panel.style.overflowX = 'hidden';
    panel.style.overflowY = 'hidden';
    jest.spyOn(panel, 'getBoundingClientRect').mockReturnValue(rectangle(80, 30, 400, 350));
    document.body.appendChild(panel);
    panel.appendChild(host);
    service.open(470, 350);
    expect(menu().style.left).toBe('170px');
    expect(menu().style.top).toBe('6px');
    host.remove();
    panel.remove();
  });

  it('limits oversized menus to a small editor area with internal scrolling', () => {
    jest.mocked(host.getBoundingClientRect).mockReturnValue(rectangle(100, 50, 140, 100));
    service.open(230, 140);
    expect(menu().style.maxWidth).toBe('128px');
    expect(menu().style.minWidth).toBe('128px');
    expect(menu().style.maxHeight).toBe('88px');
    expect(menu().style.overflowY).toBe('auto');
    expect(menu().style.left).toBe('6px');
    expect(menu().style.top).toBe('6px');
  });

  it('replaces and closes menus without leaving old document listeners', () => {
    service.open(120, 80);
    const old = menu();
    service.open(130, 90);
    expect(old.isConnected).toBe(false);
    expect(host.querySelectorAll('.ctx-menu').length).toBe(1);
    clickMenuItem(TRANSLATIONS.ru.pixiEditor.contextMenu.duplicate);
    expect(bus.emit).toHaveBeenCalledWith({ t: 'DUPLICATE' });
    expect(host.querySelector('.ctx-menu')).toBeNull();
    service.open(120, 80);
    window.dispatchEvent(new Event('resize'));
    expect(host.querySelector('.ctx-menu')).toBeNull();
  });

  describe.each(SUPPORTED_APP_LANGUAGES)('localization for "%s"', (lang) => {
    beforeEach(() => {
      activeLanguage = lang;
    });

    it('renders translated creation items when nothing is selected and emits commands', () => {
      const cm = TRANSLATIONS[lang].pixiEditor.contextMenu;
      state = { selectedIds: [], nodes: {} };

      service.open(120, 80);
      expect(menuLabels()).toEqual([
        cm.addText,
        cm.addImageUrl,
        cm.addVideoUrl,
        cm.addIframeUrl,
        cm.addRectangle,
        cm.addEllipse,
        cm.addLine,
      ]);

      clickMenuItem(cm.addText);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'ADD_TEXT', x: 0, y: 0 });

      service.open(120, 80);
      clickMenuItem(cm.addRectangle);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'ADD_SHAPE', shape: 'rect', x: 120, y: 120 });

      service.open(120, 80);
      clickMenuItem(cm.addEllipse);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'ADD_SHAPE', shape: 'ellipse', x: 140, y: 140 });

      service.open(120, 80);
      clickMenuItem(cm.addLine);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'ADD_SHAPE', shape: 'line', x: 160, y: 160, w: 220, h: 1 });
    });

    it('renders translated selection, group, ungroup, background, and interactive items', () => {
      const cm = TRANSLATIONS[lang].pixiEditor.contextMenu;

      // Multi-selection -> Group
      state = {
        selectedIds: ['a', 'b'],
        nodes: {
          a: { id: 'a', type: 'shape' },
          b: { id: 'b', type: 'text' },
        },
      };
      service.open(120, 80);
      expect(menuLabels()).toEqual([
        cm.group,
        cm.duplicate,
        cm.delete,
        cm.bringForward,
        cm.sendBackward,
      ]);
      clickMenuItem(cm.group);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'GROUP', ids: ['a', 'b'] });

      // Single group -> Ungroup
      state = {
        selectedIds: ['g1'],
        nodes: { g1: { id: 'g1', type: 'group' } },
      };
      service.open(120, 80);
      expect(menuLabels()).toContain(cm.ungroup);
      clickMenuItem(cm.ungroup);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'UNGROUP', id: 'g1' });

      // Shape -> background + z-index + delete
      state = {
        selectedIds: ['s1'],
        nodes: { s1: { id: 's1', type: 'shape' } },
      };
      service.open(120, 80);
      expect(menuLabels()).toEqual([
        cm.setBackgroundImage,
        cm.clearBackground,
        cm.duplicate,
        cm.delete,
        cm.bringForward,
        cm.sendBackward,
      ]);
      clickMenuItem(cm.clearBackground);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'CLEAR_SHAPE_BACKGROUND' });

      service.open(120, 80);
      clickMenuItem(cm.bringForward);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'BRING_FORWARD' });

      service.open(120, 80);
      clickMenuItem(cm.sendBackward);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'SEND_BACKWARD' });

      service.open(120, 80);
      clickMenuItem(cm.delete);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'DELETE' });

      // Text -> background
      state = {
        selectedIds: ['t1'],
        nodes: { t1: { id: 't1', type: 'text' } },
      };
      service.open(120, 80);
      expect(menuLabels()).toContain(cm.setBackgroundImage);
      expect(menuLabels()).toContain(cm.clearBackground);
      clickMenuItem(cm.clearBackground);
      expect(bus.emit).toHaveBeenCalledWith({ t: 'CLEAR_TEXT_BACKGROUND' });

      // Iframe & Video -> Enable interaction
      for (const nodeType of ['iframe', 'video'] as const) {
        state = {
          selectedIds: ['m1'],
          nodes: { m1: { id: 'm1', type: nodeType } },
        };
        service.open(120, 80);
        expect(menuLabels()).toContain(cm.enableInteraction);
        clickMenuItem(cm.enableInteraction);
        expect(bus.emit).toHaveBeenCalledWith({ t: 'ENABLE_IFRAME_INTERACTIVE' });
      }
    });

    it('translates URL dialog and supports confirm and cancel flows', async () => {
      const cm = TRANSLATIONS[lang].pixiEditor.contextMenu;
      const dlg = TRANSLATIONS[lang].pixiEditor.urlDialog;
      state = { selectedIds: [], nodes: {} };

      // Image URL confirm via button
      service.open(120, 80);
      clickMenuItem(cm.addImageUrl);
      const imageDialog = urlDialog();
      expect(imageDialog.title.textContent).toBe(dlg.imageTitle);
      expect(imageDialog.input.placeholder).toBe(dlg.placeholder);
      expect(imageDialog.confirm.textContent).toBe(dlg.confirm);
      expect(imageDialog.cancel.textContent).toBe(dlg.cancel);
      imageDialog.input.value = '  https://example.com/img.png  ';
      imageDialog.confirm.click();
      await flushMicrotasks();
      expect(bus.emit).toHaveBeenCalledWith({
        t: 'ADD_IMAGE',
        url: 'https://example.com/img.png',
      });
      expect(document.querySelector('[data-lyricast-dialog="true"]')).toBeNull();

      // Video URL confirm via Enter
      service.open(120, 80);
      clickMenuItem(cm.addVideoUrl);
      const videoDialog = urlDialog();
      expect(videoDialog.title.textContent).toBe(dlg.videoTitle);
      videoDialog.input.value = 'https://example.com/video.mp4';
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await flushMicrotasks();
      expect(bus.emit).toHaveBeenCalledWith({
        t: 'ADD_VIDEO',
        url: 'https://example.com/video.mp4',
      });

      // Iframe URL cancel via Cancel button
      bus.emit.mockClear();
      service.open(120, 80);
      clickMenuItem(cm.addIframeUrl);
      const iframeDialog = urlDialog();
      expect(iframeDialog.title.textContent).toBe(dlg.iframeTitle);
      iframeDialog.input.value = 'https://example.com/embed';
      iframeDialog.cancel.click();
      await flushMicrotasks();
      expect(bus.emit).not.toHaveBeenCalled();
      expect(document.querySelector('[data-lyricast-dialog="true"]')).toBeNull();

      // Background image URL cancel via Escape
      state = {
        selectedIds: ['t1'],
        nodes: { t1: { id: 't1', type: 'text' } },
      };
      service.open(120, 80);
      clickMenuItem(cm.setBackgroundImage);
      const bgDialog = urlDialog();
      expect(bgDialog.title.textContent).toBe(dlg.backgroundImageTitle);
      bgDialog.input.value = 'data:image/png;base64,abc';
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await flushMicrotasks();
      expect(bus.emit).not.toHaveBeenCalled();
      expect(document.querySelector('[data-lyricast-dialog="true"]')).toBeNull();
    });
  });

  it('refreshes labels of open menu and URL dialog when language changes and cleans up on destroy', async () => {
    state = { selectedIds: [], nodes: {} };
    activeLanguage = 'ru';
    service.open(120, 80);
    expect(menuLabels()[0]).toBe(TRANSLATIONS.ru.pixiEditor.contextMenu.addText);

    activeLanguage = 'ky';
    service.refreshLabels();
    expect(menuLabels()[0]).toBe(TRANSLATIONS.ky.pixiEditor.contextMenu.addText);

    clickMenuItem(TRANSLATIONS.ky.pixiEditor.contextMenu.addImageUrl);
    const dialog = urlDialog();
    expect(dialog.title.textContent).toBe(TRANSLATIONS.ky.pixiEditor.urlDialog.imageTitle);

    activeLanguage = 'kk';
    service.refreshLabels();
    expect(dialog.title.textContent).toBe(TRANSLATIONS.kk.pixiEditor.urlDialog.imageTitle);
    expect(dialog.input.placeholder).toBe(TRANSLATIONS.kk.pixiEditor.urlDialog.placeholder);
    expect(dialog.confirm.textContent).toBe(TRANSLATIONS.kk.pixiEditor.urlDialog.confirm);
    expect(dialog.cancel.textContent).toBe(TRANSLATIONS.kk.pixiEditor.urlDialog.cancel);

    service.destroy();
    await flushMicrotasks();
    expect(document.querySelector('[data-lyricast-dialog="true"]')).toBeNull();
    expect(bus.emit).not.toHaveBeenCalled();
  });
});
