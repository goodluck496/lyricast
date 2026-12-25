import { TestBed } from '@angular/core/testing';
import { Application, Container } from 'pixi.js';
import { EditorStore } from './editor-store.service';
import { SceneViewportService } from './scene-viewport.service';
import { DEFAULT_CONFIG, EDITOR_CONFIG } from '../types';

jest.mock('pixi.js', () => {
  class Container {
    x = 0; y = 0;
    scale = { x: 1, y: 1, set(value: number) { this.x = value; this.y = value; } };
    addChild = jest.fn(); removeChild = jest.fn(); destroy = jest.fn();
  }
  class Graphics extends Container {
    setStrokeStyle() { return this; }
    moveTo() { return this; }
    lineTo() { return this; }
    stroke() { return this; }
  }
  return { Application: class {}, Container, Graphics };
});

describe('Slide viewport resizing', () => {
  let viewport: SceneViewportService;
  let store: EditorStore;
  let screen: { width: number; height: number };
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [SceneViewportService, EditorStore, { provide: EDITOR_CONFIG, useValue: DEFAULT_CONFIG }] });
    viewport = TestBed.inject(SceneViewportService);
    store = TestBed.inject(EditorStore);
    screen = { width: 720, height: 600 };
    viewport.app = new Application();
    Object.defineProperty(viewport.app, 'screen', { value: screen });
    viewport.world = new Container();
    viewport.aspectRatio = '16:9';
    viewport.updateSceneBounds();
  });

  it.each<{ ratio: '16:9' | '4:3' | 'none' }>([
    { ratio: '16:9' }, { ratio: '4:3' }, { ratio: 'none' },
  ])('keeps $ratio slide coordinates through panel resize and return', ({ ratio }) => {
    viewport.aspectRatio = ratio;
    viewport.updateSceneBounds();
    const width = viewport.sceneWidth;
    const height = viewport.sceneHeight;
    screen.width = 1000;
    screen.height = 650;
    viewport.updateSceneBounds();
    expect(viewport.baseSceneWidth).toBe(width);
    expect(viewport.baseSceneHeight).toBe(height);
    expect(viewport.sceneWidth).toBe(width);
    expect(viewport.sceneHeight).toBe(height);
    expect(viewport.world.scale.x).toBeGreaterThan(1);
    expect(viewport.world.x * 2 + width * viewport.world.scale.x).toBeCloseTo(screen.width);
    expect(viewport.world.y * 2 + height * viewport.world.scale.y).toBeCloseTo(screen.height);
    screen.width = 720;
    screen.height = 600;
    viewport.updateSceneBounds();
    expect(viewport.world.scale.x).toBeCloseTo(1);
    expect(viewport.sceneWidth).toBe(width);
  });

  it('applies zoom to the viewing transform without changing serialized slide dimensions', () => {
    const width = viewport.baseSceneWidth;
    const height = viewport.baseSceneHeight;
    store.setZoom(2);
    viewport.updateSceneBounds();
    expect(viewport.world.scale.x).toBeCloseTo(2);
    expect(viewport.sceneWidth).toBe(width);
    expect(viewport.sceneHeight).toBe(height);
    expect(viewport.baseSceneWidth).toBe(width);
    expect(viewport.baseSceneHeight).toBe(height);
  });
});
