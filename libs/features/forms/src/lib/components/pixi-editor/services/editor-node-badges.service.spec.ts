import { TestBed } from '@angular/core/testing';
import type { NodeType } from '../enums';
import { EditorNodeBadgesService } from './editor-node-badges.service';

function node(type: NodeType, id = 'block', audioUrl?: string, audioAssetId?: string, url?: string) {
  return { id, type, ref: {
    destroyed: false, visible: true, isCastingMode: false, eventMode: 'static',
    audioUrl, audioAssetId, url,
    toGlobal: jest.fn(() => ({ x: 100, y: 50 })),
  } };
}

describe('Editor-only node badges', () => {
  let host: HTMLDivElement;
  let badges: EditorNodeBadgesService;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [EditorNodeBadgesService] });
    host = document.createElement('div');
    badges = TestBed.inject(EditorNodeBadgesService);
    badges.setHost(host);
  });

  it.each<{ type: NodeType; icon: string }>([
    { type: 'text', icon: 'align-left' }, { type: 'image', icon: 'image' },
    { type: 'video', icon: 'video' }, { type: 'iframe', icon: 'globe' },
    { type: 'shape', icon: 'stop' }, { type: 'brush', icon: 'pencil' },
    { type: 'group', icon: 'th-large' },
  ])('shows a $type pictogram outside the canvas artwork', ({ type, icon }) => {
    const canvas = document.createElement('canvas');
    host.appendChild(canvas);
    badges.sync([node(type)]);
    const marker = host.querySelector('[data-editor-node-badge]');
    expect(marker?.classList.contains('pi-' + icon)).toBe(true);
    expect(canvas.contains(marker)).toBe(false);
    expect(marker?.getAttribute('aria-label')).toBeTruthy();
  });

  it('changes a background shape icon to audio and back without duplicating DOM nodes', () => {
    const block = node('shape');
    badges.sync([block]);
    const marker = host.firstElementChild;
    block.ref.audioUrl = 'svc://assets/audio/file';
    badges.sync([block]);
    expect(host.firstElementChild).toBe(marker);
    expect(marker?.classList.contains('pi-volume-up')).toBe(true);
    block.ref.audioUrl = undefined;
    badges.sync([block]);
    expect(marker?.classList.contains('pi-stop')).toBe(true);
    expect(host.children.length).toBe(1);
  });

  it('keeps a readable corner offset while blocks move and does not intercept dragging', () => {
    const block = node('image');
    badges.sync([block]);
    expect(host.firstElementChild?.getAttribute('style')).toContain('translate(108px, 58px)');
    expect(host.firstElementChild?.getAttribute('style')).toContain('pointer-events: none');
    block.ref.toGlobal.mockReturnValue({ x: 240, y: 80 });
    badges.sync([block]);
    expect(host.firstElementChild?.getAttribute('style')).toContain('translate(248px, 88px)');
  });

  it('removes badges for deleted, hidden, grouped-child and casting nodes', () => {
    const block = node('text');
    badges.sync([block]);
    block.ref.isCastingMode = true;
    badges.sync([block]);
    expect(host.children.length).toBe(0);
    block.ref.isCastingMode = false;
    block.ref.eventMode = 'none';
    badges.sync([block]);
    expect(host.children.length).toBe(0);
    block.ref.eventMode = 'static';
    badges.sync([block]);
    badges.sync([]);
    expect(host.children.length).toBe(0);
  });

  it('cleans up decorations without removing the editor canvas', () => {
    const canvas = document.createElement('canvas');
    host.appendChild(canvas);
    badges.sync([node('iframe')]);
    badges.clear();
    expect(host.children.length).toBe(1);
    expect(host.firstElementChild).toBe(canvas);
  });
});
