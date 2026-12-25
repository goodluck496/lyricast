import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import type { NodeType } from '../enums';

interface BadgeNode {
  id: string;
  type: NodeType;
  ref: {
    destroyed: boolean;
    visible: boolean;
    eventMode?: string;
    isCastingMode?: boolean;
    audioUrl?: string;
    audioAssetId?: string;
    url?: string;
    toGlobal(point: { x: number; y: number }): { x: number; y: number };
  };
}

interface BadgeEntry { element: HTMLSpanElement; icon: string; position: string; }
const TYPES: Record<NodeType, { icon: string; label: string }> = {
  text: { icon: 'align-left', label: 'Текст' },
  image: { icon: 'image', label: 'Изображение' },
  video: { icon: 'video', label: 'Видео' },
  iframe: { icon: 'globe', label: 'Веб-контент' },
  shape: { icon: 'stop', label: 'Фигура' },
  brush: { icon: 'pencil', label: 'Рисунок' },
  group: { icon: 'th-large', label: 'Группа' },
};

/** DOM decorations belong to the editor host, never to the exported Pixi scene. */
@Injectable()
export class EditorNodeBadgesService {
  private readonly document = inject(DOCUMENT);
  private host?: HTMLElement;
  private readonly badges = new Map<string, BadgeEntry>();

  setHost(host: HTMLElement): void {
    if (this.host !== host) this.clear();
    this.host = host;
  }

  sync(nodes: readonly BadgeNode[]): void {
    if (!this.host) return;
    const active = new Set<string>();
    for (const node of nodes) {
      if (node.ref.destroyed || !node.ref.visible || node.ref.isCastingMode || node.ref.eventMode === 'none') continue;
      active.add(node.id);
      let entry = this.badges.get(node.id);
      if (!entry) {
        const element = this.document.createElement('span');
        element.dataset['editorNodeBadge'] = node.id;
        element.setAttribute('role', 'img');
        Object.assign(element.style, {
          position: 'absolute', left: '0', top: '0', width: '24px', height: '24px',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          borderRadius: '6px', border: '1px solid rgb(255 255 255 / 35%)',
          background: 'rgb(15 23 42 / 88%)', color: '#fff', fontSize: '13px',
          boxShadow: '0 1px 4px rgb(0 0 0 / 30%)', boxSizing: 'border-box',
          pointerEvents: 'none', userSelect: 'none', zIndex: '6',
        });
        this.host.appendChild(element);
        entry = { element, icon: '', position: '' };
        this.badges.set(node.id, entry);
      }
      const type = node.type === 'shape' && (node.ref.audioUrl || node.ref.audioAssetId)
        ? { icon: 'volume-up', label: 'Аудио с фоном' }
        : node.type === 'iframe' && /(?:youtube|youtu\.be)/i.test(node.ref.url ?? '')
          ? { icon: 'youtube', label: 'YouTube' } : TYPES[node.type];
      if (entry.icon !== type.icon) {
        entry.element.className = `pi pi-${type.icon}`;
        entry.element.setAttribute('aria-label', type.label);
        entry.element.title = type.label;
        entry.icon = type.icon;
      }
      const point = node.ref.toGlobal({ x: 0, y: 0 });
      const position = `translate(${Math.round(point.x + 8)}px, ${Math.round(point.y + 8)}px)`;
      if (entry.position !== position) {
        entry.element.style.transform = position;
        entry.position = position;
      }
    }
    for (const [id, entry] of this.badges) {
      if (!active.has(id)) {
        entry.element.remove();
        this.badges.delete(id);
      }
    }
  }

  clear(): void {
    for (const { element } of this.badges.values()) element.remove();
    this.badges.clear();
  }
}
