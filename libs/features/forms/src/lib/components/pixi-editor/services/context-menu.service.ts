import { fromEvent, Subject } from 'rxjs';
import { filter, first, takeUntil } from 'rxjs/operators';
import { RU_TRANSLATIONS, TranslationKey } from '@lyri-cast/common-browser';

// Minimal interfaces to decouple from the monolithic file
export interface NodeStateLike { id: string; type: 'text'|'image'|'video'|'iframe'|'shape'|'group'|'brush' }
export interface EditorStateLike { selectedIds: string[]; nodes: Record<string, NodeStateLike> }
export interface EditorStoreLike {
  snapshot<T>(selector: (s: EditorStateLike) => T): T;
}
export interface CommandBusLike {
  emit(cmd: unknown): void;
}

export type ContextMenuTranslationKey = Extract<
  TranslationKey,
  `pixiEditor.contextMenu.${string}` | `pixiEditor.urlDialog.${string}`
>;

export type ContextMenuTranslateFn = (key: ContextMenuTranslationKey) => string;

const DEFAULT_TRANSLATIONS: Record<ContextMenuTranslationKey, string> = {
  'pixiEditor.contextMenu.addText': RU_TRANSLATIONS.pixiEditor.contextMenu.addText,
  'pixiEditor.contextMenu.addImage': RU_TRANSLATIONS.pixiEditor.contextMenu.addImage,
  'pixiEditor.contextMenu.addImageUrl': RU_TRANSLATIONS.pixiEditor.contextMenu.addImageUrl,
  'pixiEditor.contextMenu.addVideo': RU_TRANSLATIONS.pixiEditor.contextMenu.addVideo,
  'pixiEditor.contextMenu.addVideoUrl': RU_TRANSLATIONS.pixiEditor.contextMenu.addVideoUrl,
  'pixiEditor.contextMenu.addIframe': RU_TRANSLATIONS.pixiEditor.contextMenu.addIframe,
  'pixiEditor.contextMenu.addIframeUrl': RU_TRANSLATIONS.pixiEditor.contextMenu.addIframeUrl,
  'pixiEditor.contextMenu.addShape': RU_TRANSLATIONS.pixiEditor.contextMenu.addShape,
  'pixiEditor.contextMenu.addRectangle': RU_TRANSLATIONS.pixiEditor.contextMenu.addRectangle,
  'pixiEditor.contextMenu.addEllipse': RU_TRANSLATIONS.pixiEditor.contextMenu.addEllipse,
  'pixiEditor.contextMenu.addLine': RU_TRANSLATIONS.pixiEditor.contextMenu.addLine,
  'pixiEditor.contextMenu.group': RU_TRANSLATIONS.pixiEditor.contextMenu.group,
  'pixiEditor.contextMenu.ungroup': RU_TRANSLATIONS.pixiEditor.contextMenu.ungroup,
  'pixiEditor.contextMenu.setBackgroundImage': RU_TRANSLATIONS.pixiEditor.contextMenu.setBackgroundImage,
  'pixiEditor.contextMenu.clearBackground': RU_TRANSLATIONS.pixiEditor.contextMenu.clearBackground,
  'pixiEditor.contextMenu.enableInteraction': RU_TRANSLATIONS.pixiEditor.contextMenu.enableInteraction,
  'pixiEditor.contextMenu.textBackground': RU_TRANSLATIONS.pixiEditor.contextMenu.textBackground,
  'pixiEditor.contextMenu.interactive': RU_TRANSLATIONS.pixiEditor.contextMenu.interactive,
  'pixiEditor.contextMenu.duplicate': RU_TRANSLATIONS.pixiEditor.contextMenu.duplicate,
  'pixiEditor.contextMenu.delete': RU_TRANSLATIONS.pixiEditor.contextMenu.delete,
  'pixiEditor.contextMenu.bringForward': RU_TRANSLATIONS.pixiEditor.contextMenu.bringForward,
  'pixiEditor.contextMenu.sendBackward': RU_TRANSLATIONS.pixiEditor.contextMenu.sendBackward,
  'pixiEditor.contextMenu.bringToFront': RU_TRANSLATIONS.pixiEditor.contextMenu.bringToFront,
  'pixiEditor.contextMenu.sendToBack': RU_TRANSLATIONS.pixiEditor.contextMenu.sendToBack,
  'pixiEditor.urlDialog.imageTitle': RU_TRANSLATIONS.pixiEditor.urlDialog.imageTitle,
  'pixiEditor.urlDialog.videoTitle': RU_TRANSLATIONS.pixiEditor.urlDialog.videoTitle,
  'pixiEditor.urlDialog.iframeTitle': RU_TRANSLATIONS.pixiEditor.urlDialog.iframeTitle,
  'pixiEditor.urlDialog.backgroundImageTitle': RU_TRANSLATIONS.pixiEditor.urlDialog.backgroundImageTitle,
  'pixiEditor.urlDialog.placeholder': RU_TRANSLATIONS.pixiEditor.urlDialog.placeholder,
  'pixiEditor.urlDialog.confirm': RU_TRANSLATIONS.pixiEditor.urlDialog.confirm,
  'pixiEditor.urlDialog.cancel': RU_TRANSLATIONS.pixiEditor.urlDialog.cancel,
};

const defaultTranslate: ContextMenuTranslateFn = (key) => DEFAULT_TRANSLATIONS[key];

export class ContextMenuService {
  private menuEl?: HTMLDivElement;
  private menuClosed$?: Subject<void>;
  private menuLabelBindings: Array<() => void> = [];
  private activeDialogClose?: () => void;
  private dialogLabelBindings: Array<() => void> = [];

  constructor(
    private readonly host: HTMLDivElement,
    private readonly bus: CommandBusLike,
    private readonly store: EditorStoreLike,
    private readonly translate: ContextMenuTranslateFn = defaultTranslate,
  ) {}

  private askUrl(titleKey: ContextMenuTranslationKey): Promise<string | null> {
    this.activeDialogClose?.();

    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.dataset['lyricastDialog'] = 'true';
      Object.assign(overlay.style, {
        position: 'fixed', left: '0', top: '0', right: '0', bottom: '0',
        background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: '2000'
      });
      const panel = document.createElement('div');
      Object.assign(panel.style, {
        background: '#0b1220', color: '#e5e7eb', border: '1px solid #334155', borderRadius: '10px',
        padding: '16px', minWidth: '420px', boxShadow: '0 10px 30px rgba(0,0,0,0.45)'
      });
      const h = document.createElement('div');
      h.style.marginBottom = '8px';
      h.style.fontWeight = '600';
      const input = document.createElement('input');
      input.type = 'text';
      Object.assign(input.style, { width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #475569', outline: 'none', background: '#111827', color: '#e5e7eb' });
      const row = document.createElement('div');
      Object.assign(row.style, { display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px' });
      const ok = document.createElement('button');
      Object.assign(ok.style, { padding: '6px 12px', borderRadius: '8px', border: '1px solid #94a3b8', cursor: 'pointer' });
      const cancel = document.createElement('button');
      Object.assign(cancel.style, { padding: '6px 12px', borderRadius: '8px', border: '1px solid #94a3b8', cursor: 'pointer' });

      const updateDialogLabels = () => {
        h.textContent = this.translate(titleKey);
        input.placeholder = this.translate('pixiEditor.urlDialog.placeholder');
        ok.textContent = this.translate('pixiEditor.urlDialog.confirm');
        cancel.textContent = this.translate('pixiEditor.urlDialog.cancel');
      };
      updateDialogLabels();
      this.dialogLabelBindings = [updateDialogLabels];

      const closed$ = new Subject<void>();
      let settled = false;
      const focusTimer = setTimeout(() => input.focus(), 0);
      const cancelDialog = () => close(null);
      this.activeDialogClose = cancelDialog;

      const close = (val: string | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(focusTimer);
        this.dialogLabelBindings = [];
        if (this.activeDialogClose === cancelDialog) {
          this.activeDialogClose = undefined;
        }
        closed$.next();
        closed$.complete();
        overlay.remove();
        resolve(val?.trim() ? val.trim() : null);
      };

      const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(null); if (e.key === 'Enter') close(input.value); };
      ok.onclick = () => close(input.value);
      cancel.onclick = () => close(null);
      row.append(cancel, ok);
      panel.append(h, input, row);
      overlay.append(panel);
      document.body.appendChild(overlay);

      fromEvent<ClipboardEvent>(input, 'paste').pipe(takeUntil(closed$)).subscribe((ev) => { ev.stopPropagation(); });
      fromEvent<KeyboardEvent>(window, 'keydown').pipe(takeUntil(closed$)).subscribe(onKey);
    });
  }

  open(x: number, y: number) {
    this.close();
    const el = document.createElement('div');
    el.className = 'ctx-menu';
    const rect = this.host.getBoundingClientRect();
    const bounds = this.visibleBounds(rect);
    const availableWidth = Math.max(0, bounds.right - bounds.left);
    const availableHeight = Math.max(0, bounds.bottom - bounds.top);
    if (!availableWidth || !availableHeight) return;
    Object.assign(el.style, {
      position: 'absolute', left: '0', top: '0', visibility: 'hidden',
      boxSizing: 'border-box', overflowY: 'auto', overflowX: 'hidden',
      maxWidth: `${availableWidth}px`, maxHeight: `${availableHeight}px`,
      overflowWrap: 'anywhere',
      background: '#111827', color: '#e5e7eb',
      border: '1px solid #334155', borderRadius: '8px',
      padding: '6px 0', zIndex: '50', minWidth: `${Math.min(180, availableWidth)}px`,
      boxShadow: '0 8px 20px rgba(0,0,0,0.35)'
    });

    const menuClosed$ = new Subject<void>();
    this.menuClosed$ = menuClosed$;
    const addItem = (labelKey: ContextMenuTranslationKey, action: () => void) => {
      const i = document.createElement('div');
      const updateLabel = () => {
        i.textContent = this.translate(labelKey);
      };
      updateLabel();
      this.menuLabelBindings.push(updateLabel);
      Object.assign(i.style, { padding: '8px 12px', cursor: 'pointer', userSelect: 'none' });
      fromEvent<MouseEvent>(i, 'mouseenter').pipe(takeUntil(menuClosed$)).subscribe(() => i.style.background = '#1f2937');
      fromEvent<MouseEvent>(i, 'mouseleave').pipe(takeUntil(menuClosed$)).subscribe(() => i.style.background = 'transparent');
      fromEvent<MouseEvent>(i, 'click').pipe(takeUntil(menuClosed$)).subscribe(() => { action(); closeLocal(); });
      el.appendChild(i);
    };
    const closeLocal = () => this.close();

    const hasSelection = (this.store.snapshot(s => s.selectedIds)?.length || 0) > 0;
    if (!hasSelection) {
      addItem('pixiEditor.contextMenu.addText', () => this.bus.emit({ t: 'ADD_TEXT', x: 0, y: 0 }));
      addItem('pixiEditor.contextMenu.addImageUrl', async () => { const url = await this.askUrl('pixiEditor.urlDialog.imageTitle'); if (url) this.bus.emit({ t: 'ADD_IMAGE', url }); });
      addItem('pixiEditor.contextMenu.addVideoUrl', async () => { const url = await this.askUrl('pixiEditor.urlDialog.videoTitle'); if (url) this.bus.emit({ t: 'ADD_VIDEO', url }); });
      addItem('pixiEditor.contextMenu.addIframeUrl', async () => { const url = await this.askUrl('pixiEditor.urlDialog.iframeTitle'); if (url) this.bus.emit({ t: 'ADD_IFRAME', url }); });
      addItem('pixiEditor.contextMenu.addRectangle', () => this.bus.emit({ t: 'ADD_SHAPE', shape: 'rect', x: 120, y: 120 }));
      addItem('pixiEditor.contextMenu.addEllipse', () => this.bus.emit({ t: 'ADD_SHAPE', shape: 'ellipse', x: 140, y: 140 }));
      addItem('pixiEditor.contextMenu.addLine', () => this.bus.emit({ t: 'ADD_SHAPE', shape: 'line', x: 160, y: 160, w: 220, h: 1 }));
      const sepAdd = document.createElement('div'); Object.assign(sepAdd.style, { borderTop: '1px solid #334155', margin: '6px 0' });
      el.appendChild(sepAdd);
    }

    const selection = this.store.snapshot(s => s.selectedIds) || [];
    if (selection.length >= 2) {
      addItem('pixiEditor.contextMenu.group', () => this.bus.emit({ t: 'GROUP', ids: selection }));
    }
    const selectedId = selection.length === 1 ? selection[0] : undefined;
    const selectedType = selectedId ? this.store.snapshot(s => s.nodes)[selectedId]?.type : undefined;
    const isGroup = selectedType === 'group';
    if (isGroup) {
      addItem('pixiEditor.contextMenu.ungroup', () => { if (selectedId) this.bus.emit({ t: 'UNGROUP', id: selectedId }); });
    }
    // Background actions for shapes and text
    if (selectedType === 'shape') {
      addItem('pixiEditor.contextMenu.setBackgroundImage', async () => { const url = await this.askUrl('pixiEditor.urlDialog.backgroundImageTitle'); if (url) this.bus.emit({ t: 'SET_SHAPE_BACKGROUND', url }); });
      addItem('pixiEditor.contextMenu.clearBackground', () => this.bus.emit({ t: 'CLEAR_SHAPE_BACKGROUND' }));
    } else if (selectedType === 'text') {
      addItem('pixiEditor.contextMenu.setBackgroundImage', async () => { const url = await this.askUrl('pixiEditor.urlDialog.backgroundImageTitle'); if (url) this.bus.emit({ t: 'SET_TEXT_BACKGROUND', url }); });
      addItem('pixiEditor.contextMenu.clearBackground', () => this.bus.emit({ t: 'CLEAR_TEXT_BACKGROUND' }));
    }
    // Interactive mode for iframe and video
    if (selectedType === 'iframe' || selectedType === 'video') {
      addItem('pixiEditor.contextMenu.enableInteraction', () => this.bus.emit({ t: 'ENABLE_IFRAME_INTERACTIVE' }));
    }
    
    // Actions for selected elements only
    if (hasSelection) {
      addItem('pixiEditor.contextMenu.duplicate', () => this.bus.emit({ t: 'DUPLICATE' }));
      addItem('pixiEditor.contextMenu.delete', () => this.bus.emit({ t: 'DELETE' }));

      // Z-index controls
      const sep = document.createElement('div'); Object.assign(sep.style, { borderTop: '1px solid #334155', margin: '6px 0' });
      el.appendChild(sep);
      addItem('pixiEditor.contextMenu.bringForward', () => this.bus.emit({ t: 'BRING_FORWARD' }));
      addItem('pixiEditor.contextMenu.sendBackward', () => this.bus.emit({ t: 'SEND_BACKWARD' }));
    }

    this.host.appendChild(el);
    this.menuEl = el;
    const position = placeContextMenu({ x, y }, { width: el.offsetWidth, height: el.offsetHeight }, bounds);
    el.style.left = `${position.x - rect.left + this.host.scrollLeft - this.host.clientLeft}px`;
    el.style.top = `${position.y - rect.top + this.host.scrollTop - this.host.clientTop}px`;
    el.style.visibility = 'visible';

    // Opening is a contextmenu event, so these click listeners need no delayed setup.
    fromEvent<MouseEvent>(document, 'click')
      .pipe(first(), takeUntil(menuClosed$))
      .subscribe(closeLocal);
    fromEvent<KeyboardEvent>(document, 'keydown')
      .pipe(filter(event => event.key === 'Escape'), first(), takeUntil(menuClosed$))
      .subscribe(closeLocal);
    fromEvent(window, 'resize').pipe(first(), takeUntil(menuClosed$)).subscribe(closeLocal);
  }

  refreshLabels(): void {
    for (const update of this.menuLabelBindings) {
      update();
    }
    for (const update of this.dialogLabelBindings) {
      update();
    }
  }

  private visibleBounds(hostRect: DOMRect): MenuBounds {
    const bounds = {
      left: Math.max(0, hostRect.left), top: Math.max(0, hostRect.top),
      right: Math.min(window.innerWidth, hostRect.right), bottom: Math.min(window.innerHeight, hostRect.bottom),
    };
    // The canvas host itself allows overflow, but its editor panels may clip it.
    for (let parent = this.host.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      const rect = parent.getBoundingClientRect();
      if (/(hidden|clip|scroll|auto)/.test(style.overflowX || style.overflow)) {
        bounds.left = Math.max(bounds.left, rect.left);
        bounds.right = Math.min(bounds.right, rect.right);
      }
      if (/(hidden|clip|scroll|auto)/.test(style.overflowY || style.overflow)) {
        bounds.top = Math.max(bounds.top, rect.top);
        bounds.bottom = Math.min(bounds.bottom, rect.bottom);
      }
    }
    const margin = 6;
    return { left: bounds.left + margin, top: bounds.top + margin,
      right: bounds.right - margin, bottom: bounds.bottom - margin };
  }

  close(): void {
    this.menuLabelBindings = [];
    this.menuClosed$?.next();
    this.menuClosed$?.complete();
    this.menuClosed$ = undefined;
    this.menuEl?.remove();
    this.menuEl = undefined;
  }

  destroy(): void {
    this.close();
    this.activeDialogClose?.();
  }
}

interface MenuBounds { left: number; top: number; right: number; bottom: number; }

function placeContextMenu(
  point: { x: number; y: number }, size: { width: number; height: number }, bounds: MenuBounds
): { x: number; y: number } {
  const width = Math.min(size.width, Math.max(0, bounds.right - bounds.left));
  const height = Math.min(size.height, Math.max(0, bounds.bottom - bounds.top));
  const x = point.x + width <= bounds.right ? point.x : point.x - width;
  const y = point.y + height <= bounds.bottom ? point.y : point.y - height;
  return {
    x: Math.max(bounds.left, Math.min(x, bounds.right - width)),
    y: Math.max(bounds.top, Math.min(y, bounds.bottom - height)),
  };
}
