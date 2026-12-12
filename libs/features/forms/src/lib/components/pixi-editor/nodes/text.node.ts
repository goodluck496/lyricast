
import { BackgroundHostNode, NodeBackgroundManager } from '../mixins/background-manager';
import {
  BlurFilter,
  Graphics,
  HTMLText,
  HTMLTextStyle,
  Rectangle,
} from 'pixi.js';
import { normalizeFontWeight } from '../utils/text-utils';
import { NodeBase } from './base.node';
import { DEFAULT_CONFIG, UiTextStyles } from '../types';
import { AssetStorageService, TextFitService } from '../services';

export class TextNode extends NodeBase implements BackgroundHostNode {
  readonly type = 'text' as const;

  textHtml = 'Double-click to edit';
  style: UiTextStyles = {
    font: DEFAULT_CONFIG.defaults.family,
    weight: DEFAULT_CONFIG.defaults.weight,
    align: DEFAULT_CONFIG.defaults.align,
    valign: 'middle',
    lineHeight: DEFAULT_CONFIG.defaults.lineHeight,
    min: DEFAULT_CONFIG.defaults.textMin,
    max: DEFAULT_CONFIG.defaults.textMax,
    color: 0xffffff,
    colorHex: '#ffffff',
    shadowColor: 0x000000,
    shadowColorHex: '#000000',
    shadowSize: 0,
    shadowBlur: 0,
  };

  onFontSizeChange?: (size: number) => void;
  private sliderPreview?: { min: number; max: number; lineHeight: number };
  private resizeStart?: { width: number; height: number };
  private lastRenderSignature = '';
  private lastCalculatedFontSize = 32;
  /** Exposes the most recently computed font size for external consumers (e.g., overlays). */
  get currentFontSize(): number {
    return this.lastCalculatedFontSize;
  }

  /** Геттеры для сериализации */
  get backgroundColor(): number | null {
    return this.backgroundManager.bgFillColor;
  }

  get backgroundImageUrl(): string | undefined {
    return this.backgroundManager.bgAssetId;
  }

  private fitScheduled = false;
  private editingActive = false;
  private lastLayoutSignature = '';
  private pendingLayout?: { signature: string; task: Promise<void> };
  public readonly textDisplay: HTMLText; // <-- Объявить тип без инициализации
  private readonly shadowDisplay: HTMLText;
  private readonly bgG = new Graphics(); // Keep for solid fill drawing
  private backgroundManager: NodeBackgroundManager; // New manager instance

  constructor(
    private readonly fitter: TextFitService,
    private readonly assetStorage: AssetStorageService,
    isCastingMode = false
  ) {
    super(isCastingMode);
    this.textDisplay = new HTMLText({ text: '' }); // <-- Удалить масштабирование
    this.shadowDisplay = new HTMLText({ text: '' });
    this.backgroundManager = new NodeBackgroundManager(
      this,
      this.assetStorage,
      () => this.shadowDisplay, // Primary graphics for z-ordering
      () => this.redrawBackground() // Callback for host to redraw its solid background
    );
    // Rendering order: background (solid/image) -> text -> handles
    this.addChild(this.bgG);
    this.addChild(this.shadowDisplay);
    this.addChild(this.textDisplay);
    this.addChild(this.handlesContainer);
    this.drawFrame();
    this.drawHandles(true);
  }

  previewSlider(min: number, max: number): void {
    if (this.destroyed || this.resizeStart) return;
    this.pendingLayout = undefined;
    const size = this.currentFontSize;
    const start = this.sliderPreview ??= {
      min, max,
      lineHeight: this.textDisplay.style.lineHeight / size || this.style.lineHeight,
    };
    // Follow the moving limit when it was constraining the fitted text.
    const target = size === start.min ? this.style.min :
      size === start.max ? this.style.max : size;
    const scale = Math.max(this.style.min, Math.min(target, this.style.max)) / size;
    const scaleY = scale * this.style.lineHeight / start.lineHeight;
    this.textDisplay.scale.set(scale, scaleY);
    this.shadowDisplay.scale.set(scale, scaleY);
  }

  finishSliderPreview(): void {
    if (!this.sliderPreview || this.destroyed) return;
    this.sliderPreview = undefined;
    this.textDisplay.scale.set(1);
    this.shadowDisplay.scale.set(1);
    void this.layout();
  }

  previewResize(w: number, h: number): void {
    this.finishSliderPreview();
    if (this.w === w && this.h === h) return;
    this.resizeStart ??= { width: this.w, height: this.h };
    this.pendingLayout = undefined;
    this.updateBox(w, h);
    // Keep the existing Pixi textures while dragging. Fit only on release.
    const inset = 2 * this.padding;
    const scale = Math.min(
      (w - inset) / Math.max(1, this.resizeStart.width - inset),
      (h - inset) / Math.max(1, this.resizeStart.height - inset)
    );
    this.textDisplay.scale.set(scale);
    this.shadowDisplay.scale.set(scale);
    this.updateTextPosition();
  }

  finishResize(): void {
    if (!this.resizeStart || this.destroyed) return;
    this.resizeStart = undefined;
    this.textDisplay.scale.set(1);
    this.shadowDisplay.scale.set(1);
    this.requestFit();
  }

  private updateBox(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.drawFrame();
    this.redrawBackground();
    this.backgroundManager.updateBackgroundLayout();
    this.drawHandles();
  }

  applyBoxSize(w: number, h: number): void {
    const prevW = this.w;
    const prevH = this.h;

    const minSize = this.padding * 2 + 1;
    this.updateBox(Math.max(minSize, w), Math.max(minSize, h));

    // Check if this is a restoration call by looking for a special property.
    const restoredFontSize = (this.style as any).actualFontSize;
    if (typeof restoredFontSize === 'number' && Number.isFinite(restoredFontSize)) {
      this.applyFixedSize(restoredFontSize);
      delete this.style.actualFontSize; // Consume the property to avoid re-triggering
      return;
    }

    // If there's no size change, do nothing.
    if (this.w === prevW && this.h === prevH) {
      return;
    }

    // For user-driven resizes, decide whether to reflow or refit.
    // ONLY if we are making the box narrower AND not shorter, do we try to reflow first.
    if (this.w < prevW && this.h >= prevH) {
      this.requestReflowOrFit();
    } else {
      // In all other cases (growing, shrinking height, complex changes), find the new optimal font size.
      this.requestFit();
    }
  }

  /**
   * Applies a specific font size and lays out the text, bypassing the fit algorithm.
   * Used for restoring a node from a serialized state.
   */
  applyFixedSize(size: number) {
    this.pendingLayout = undefined;
    const changed = this.lastCalculatedFontSize !== size;
    this.lastCalculatedFontSize = size;
    if (changed) this.onFontSizeChange?.(size);
    const renderSignature = this.createRenderSignature();
    this.lastLayoutSignature = this.createLayoutSignature(renderSignature);
    // Slider limits affect fitting, but do not change the rendered style.
    if (
      this.lastRenderSignature === renderSignature &&
      this.textDisplay.style.fontSize === size
    ) return;
    this.lastRenderSignature = renderSignature;
    this.textDisplay.text = this.textHtml;

    this.textDisplay.style = new HTMLTextStyle({
      fontFamily: this.style.font,
      fontWeight: normalizeFontWeight(this.style.weight),
      align: this.style.align,
      wordWrap: true,
      breakWords: false,
      whiteSpace: 'normal',
      fill: this.style.color,
      lineHeight: size * this.style.lineHeight,
      fontSize: size,
      wordWrapWidth: Math.max(4, this.w - this.padding * 2),
      cssOverrides: this.createCssOverrides(),
    });
    this.applyShadowDisplayStyle(size);

    this.updateTextPosition();
  }

  /** Set solid background color behind text */
  setBackgroundFill(color: number | null) {
    this.backgroundManager.setBackgroundFill(color);
  }

  /** Apply an image background (URL/blob/data). */
  async setBackground(urlOrAssetId: string) {
    await this.backgroundManager.setBackground(urlOrAssetId);
  }

  /** Remove image background */
  clearBackground() {
    this.backgroundManager.clearBackground();
  }

  setEditingActive(active: boolean): void {
    this.editingActive = active;
    this.textDisplay.visible = !active;
    this.frame.visible = !active;
    this.handlesContainer.visible = !active && this.selected;

    if (active) {
      this.shadowDisplay.visible = false;
      return;
    }

    this.shadowDisplay.visible =
      (this.style.shadowSize ?? 0) > 0 || (this.style.shadowBlur ?? 0) > 0;
  }

  override setSelected(isSelected: boolean): void {
    super.setSelected(isSelected);

    if (!this.editingActive) {
      return;
    }

    this.frame.visible = false;
    this.handlesContainer.visible = false;
  }

  getEditableTextRect(): {
    left: number;
    top: number;
    width: number;
    height: number;
  } {
    const innerW = Math.max(4, this.w - this.padding * 2);
    const innerH = Math.max(4, this.h - this.padding * 2);
    const textH = Math.max(
      Math.ceil(this.textDisplay.height || 0),
      Math.ceil(this.currentFontSize * this.style.lineHeight)
    );

    let top = this.padding;
    const valign = this.style.valign ?? 'top';

    if (valign === 'middle') {
      top = this.padding + Math.max(0, (innerH - textH) / 2);
    } else if (valign === 'bottom') {
      top = this.padding + Math.max(0, innerH - textH);
    }

    return {
      left: this.padding,
      top,
      width: innerW,
      height: Math.min(innerH, textH),
    };
  }

  private createCssOverrides(): string[] {
    return [
      ...this.fitter.getFontCssOverrides(this.style.font),
      '* { margin: 0; padding: 0; }',
      'p, div { white-space: normal; word-break: normal; overflow-wrap: break-word; }',
      'ul, ol { margin-top: 0; margin-bottom: 0; margin-left: 1.2em; padding-left: 0; list-style-position: inside; }',
      'li { margin: 0; padding: 0; }',
      '.ql-align-center { text-align: center; }',
      '.ql-align-right { text-align: right; }',
      '.ql-align-justify { text-align: justify; }',
    ];
  }

  // Removed private updateBackgroundLayout()

  private redrawBackground() {
    // Solid fill
    this.bgG.clear();
    if (this.backgroundManager.bgFillColor != null) {
      this.bgG
        .roundRect(0, 0, this.w, this.h, 6)
        .fill(this.backgroundManager.bgFillColor);
    }
  }

  override drawFrame(): void {
    if (this.destroyed) return;

    const graphics = this.frame;
    if (!graphics || graphics.destroyed || typeof graphics.clear !== 'function') {
      return;
    }

    graphics.clear();

    // Keep the interaction area for selection/resize logic, but do not render
    // a visible border around text blocks in the editor.
    const marginTop = 40;
    const marginSide = 14;
    const marginBottom = 14;

    this.hitArea = new Rectangle(
      -marginSide,
      -marginTop,
      this.w + marginSide * 2,
      this.h + marginTop + marginBottom
    );
  }

  /**
   * Schedule a layout pass on the next animation frame. Multiple calls within a frame coalesce.
   * This method always re-calculates the optimal font size.
   */
  requestFit() {
    if (this.fitScheduled) return;
    this.fitScheduled = true;
    requestAnimationFrame(() => {
      this.fitScheduled = false;
      void this.layout();
    });
  }

  private reflowOrFitScheduled = false;

  /**
   * Schedules a check to see if the text can fit with the current font size after a resize.
   * If it can't, it falls back to running a full layout to find a new optimal font size.
   */
  public requestReflowOrFit() {
    if (this.reflowOrFitScheduled) return;
    this.reflowOrFitScheduled = true;
    requestAnimationFrame(() => {
      this.reflowOrFitScheduled = false;
      void this.reflowOrFit();
    });
  }

  /**
   * First, attempts to reflow the text with the current font size into the new box dimensions.
   * If the text overflows, it triggers a full `layout()` pass to find a new, smaller font size.
   */
  private async reflowOrFit() {
    if (this.destroyed || this.fitScheduled || this.resizeStart || this.sliderPreview) return;
    const signature = this.createLayoutSignature();
    if (signature === this.lastLayoutSignature || signature === this.pendingLayout?.signature) return;

    this.applyFixedSize(this.lastCalculatedFontSize);
    const innerW = Math.max(4, this.w - this.padding * 2);
    const innerH = Math.max(4, this.h - this.padding * 2);
    const fitMargin = DEFAULT_CONFIG.defaults.fitMargin;
    const { width, height } = this.textDisplay.getLocalBounds();

    if (width > innerW - fitMargin || height > innerH - fitMargin) {
      this.lastLayoutSignature = '';
      await this.layout();
    }
  }

  /**
   * Sets the position of the inner textDisplay object based on the current alignment and box size.
   */
  private updateTextPosition() {
    const anchorX =
      this.style.align === 'center'
        ? 0.5
        : this.style.align === 'right'
          ? 1
          : 0;

    const valign = this.style.valign || 'top';
    const anchorY = valign === 'middle' ? 0.5 : valign === 'bottom' ? 1 : 0;

    this.textDisplay.anchor.set(anchorX, anchorY);
    this.shadowDisplay.anchor.set(anchorX, anchorY);

    const innerW = Math.max(4, this.w - this.padding * 2);
    const innerH = Math.max(4, this.h - this.padding * 2);

    const x = this.padding + innerW * anchorX;
    const y = this.padding + innerH * anchorY;

    this.textDisplay.position.set(Math.round(x), Math.round(y));
    this.updateShadowPosition(x, y);
  }

  /**
   * Perform text layout and font size fitting for the current content and box size.
   * Uses TextFitService.fitBinary to compute an optimal font size, then positions the Pixi Text.
   */
  async layout(): Promise<void> {
    if (this.destroyed || this.resizeStart || this.sliderPreview) return;

    const signature = this.createLayoutSignature();
    if (signature === this.lastLayoutSignature) return;
    if (signature === this.pendingLayout?.signature) {
      return this.pendingLayout.task;
    }

    const isCurrent = (): boolean =>
      this.pendingLayout?.task === task &&
      !this.destroyed &&
      this.createLayoutSignature() === signature;

    const task: Promise<void> = this.fitter
      .fitBinary({
        text: this.textHtml,
        boxW: this.w,
        boxH: this.h,
        padding: this.padding,
        baseStyle: { fill: this.style.color },
        min: this.style.min,
        max: this.style.max,
        step: DEFAULT_CONFIG.defaults.fitStep,
        fitMargin: DEFAULT_CONFIG.defaults.fitMargin,
        family: this.style.font,
        weight: this.style.weight,
        align: this.style.align,
        lineHeight: this.style.lineHeight,
        hint: this.lastCalculatedFontSize,
        deadbandSteps: DEFAULT_CONFIG.defaults.deadbandSteps,
        isCurrent,
      })
      .then((size) => {
        if (isCurrent()) {
          this.applyFixedSize(size);
        }
      })
      .finally(() => {
        if (this.pendingLayout?.task === task) {
          this.pendingLayout = undefined;
        }
      });
    this.pendingLayout = { signature, task };
    return task;
  }

  private createLayoutSignature(renderSignature = this.createRenderSignature()): string {
    return `${this.style.min}:${this.style.max}:${renderSignature}`;
  }

  private createRenderSignature(): string {
    return JSON.stringify({
      textHtml: this.textHtml,
      width: this.w,
      height: this.h,
      padding: this.padding,
      font: this.style.font,
      weight: this.style.weight,
      align: this.style.align,
      valign: this.style.valign,
      lineHeight: this.style.lineHeight,
      editing: this.editingActive,
      color: this.style.color,
      colorHex: this.style.colorHex,
      shadowColor: this.style.shadowColor,
      shadowColorHex: this.style.shadowColorHex,
      shadowSize: this.style.shadowSize,
      shadowBlur: this.style.shadowBlur,
    });
  }

  private applyShadowDisplayStyle(size: number): void {
    const shadowSize = Math.max(0, Math.round(this.style.shadowSize ?? 0));
    const shadowBlur = Math.max(0, Math.round(this.style.shadowBlur ?? 0));
    this.shadowDisplay.visible =
      !this.editingActive && (shadowSize > 0 || shadowBlur > 0);
    this.shadowDisplay.text = this.textHtml;
    this.shadowDisplay.filters = shadowBlur
      ? [new BlurFilter({ strength: shadowBlur })]
      : [];

    if (this.editingActive || (!shadowSize && !shadowBlur)) return;

    this.shadowDisplay.style = new HTMLTextStyle({
      fontFamily: this.style.font,
      fontWeight: normalizeFontWeight(this.style.weight),
      align: this.style.align,
      wordWrap: true,
      breakWords: false,
      whiteSpace: 'normal',
      fill: this.style.shadowColor ?? 0x000000,
      lineHeight: size * this.style.lineHeight,
      fontSize: size,
      wordWrapWidth: Math.max(4, this.w - this.padding * 2),
      cssOverrides: this.createCssOverrides(),
    });
  }

  private updateShadowPosition(x: number, y: number): void {
    const shadowSize = Math.max(0, Math.round(this.style.shadowSize ?? 0));
    this.shadowDisplay.position.set(
      Math.round(x + shadowSize),
      Math.round(y + shadowSize)
    );
  }
}
