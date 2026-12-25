import { ContextMenuService, EditorStateLike } from './context-menu.service';

function rectangle(x: number, y: number, width: number, height: number): DOMRect {
  return { x, y, width, height, left: x, top: y, right: x + width, bottom: y + height,
    toJSON: () => ({ x, y, width, height }) };
}

describe('Editor context menu placement', () => {
  let host: HTMLDivElement;
  let service: ContextMenuService;
  const bus = { emit: jest.fn() };
  const state: EditorStateLike = { selectedIds: ['block'], nodes: { block: { id: 'block', type: 'shape' } } };

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    jest.spyOn(host, 'getBoundingClientRect').mockReturnValue(rectangle(100, 50, 500, 400));
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
    service = new ContextMenuService(host, bus, { snapshot: selector => selector(state) });
    bus.emit.mockClear();
  });
  afterEach(() => { service?.close(); host.remove(); jest.restoreAllMocks(); });

  function menu(): HTMLElement {
    const element = host.querySelector('.ctx-menu');
    if (!(element instanceof HTMLElement)) throw new Error('Menu was not opened');
    return element;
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
    const duplicate = Array.from(menu().children).find(item => item.textContent === 'Duplicate');
    if (!(duplicate instanceof HTMLElement)) throw new Error('Duplicate action missing');
    duplicate.click();
    expect(bus.emit).toHaveBeenCalledWith({ t: 'DUPLICATE' });
    expect(host.querySelector('.ctx-menu')).toBeNull();
    service.open(120, 80);
    window.dispatchEvent(new Event('resize'));
    expect(host.querySelector('.ctx-menu')).toBeNull();
  });
});
