import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { SettingsService, TranslatePipe, WindowService } from '@lyri-cast/common-browser';
import type { NdiPreviewCursor, NdiPreviewFrame, NdiPreviewInput } from '@lyri-cast/common-electron';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';
import { EMPTY, exhaustMap, switchMap, timer } from 'rxjs';

@Component({
  selector: 'lyri-free-slide-ndi-preview',
  standalone: true,
  imports: [ButtonModule, DialogModule, FormsModule, SelectModule, TooltipModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (available && channels().length) {
      <p-button label="NDI" icon="pi pi-desktop" [ariaLabel]="'freeSlides.ndiPreviewTitle' | translate"
        [pTooltip]="'freeSlides.ndiPreviewTitle' | translate" tooltipPosition="top"
        severity="secondary" (onClick)="setVisible(true)" />
    }
    <p-dialog [header]="'freeSlides.ndiPreviewTitle' | translate" [modal]="true" [draggable]="false"
      [style]="{ width: 'min(960px, 94vw)' }" [visible]="visible()"
      (visibleChange)="setVisible($event)">
      @if (channels().length > 1) {
        <p-select [ariaLabel]="'freeSlides.ndiChannelAria' | translate" [options]="channels()" optionLabel="name" optionValue="id"
          [ngModel]="channelId()" (ngModelChange)="selectChannel($event)" />
      }
      @if (picture(); as frame) {
        <img class="ndi-preview" [src]="frame" [alt]="'freeSlides.ndiImageAlt' | translate"
          draggable="false" (pointerenter)="move($event)" (pointermove)="move($event)"
          (pointerdown)="down($event)" (pointerup)="up($event)"
          (pointercancel)="release()" (lostpointercapture)="release()" (wheel)="wheel($event)" />
        <p>{{ 'freeSlides.ndiYoutubeHint' | translate }}</p>
      } @else {
        <p role="status">{{ 'freeSlides.ndiWaiting' | translate }}</p>
      }
    </p-dialog>
  `,
  styles: `
    :host(:not(:has(p-button))) {
      display: none;
    }

    .ndi-preview {
      display: block;
      width: 100%;
      margin-top: 0.75rem;
      background: #000;
      user-select: none;
      touch-action: none;
    }
  `,
})
export class FreeSlideNdiPreviewComponent {
  private readonly context = inject(WindowService).electronContext;
  private readonly settings = inject(SettingsService);
  private readonly outputChannels = toSignal(this.settings.getChannelsObservable(), { initialValue: [] });
  private readonly selected = signal<string | undefined>(undefined);
  protected readonly available = !!this.context.getNdiPreviewFrame && !!this.context.sendNdiPreviewInput;
  protected readonly channels = computed(() => this.outputChannels().filter(
    (channel) => channel.enabled && channel.targetType === 'ndi' && channel.role === 'main'
  ));
  protected readonly channelId = computed(() => {
    const channels = this.channels();
    return channels.find(({ id }) => id === this.selected())?.id
      ?? channels.find(({ id }) => id === 'main')?.id
      ?? channels[0]?.id;
  });
  protected readonly visible = signal(false);
  protected readonly picture = signal<string | null>(null);
  private cursor?: NdiPreviewCursor;
  private drag?: { channelId: string; windowId: number; pointerId: number; x: number; y: number };
  private lastMove = -Infinity;

  constructor() {
    toObservable(computed(() => this.visible() ? this.channelId() : undefined)).pipe(
      switchMap((channelId) => {
        this.release();
        this.cursor = undefined;
        this.picture.set(null);
        if (!channelId) return EMPTY;
        return timer(0, 100).pipe(exhaustMap(async () => ({
          channelId,
          frame: await this.context.getNdiPreviewFrame?.(channelId, this.cursor)
            .catch((): NdiPreviewFrame => ({ kind: 'waiting' })),
        })));
      }),
      takeUntilDestroyed(),
    ).subscribe(({ channelId, frame }) => {
      if (!this.visible() || this.channelId() !== channelId) return;
      if (frame?.kind === 'frame') {
        if (this.cursor?.windowId !== frame.cursor.windowId) this.release();
        this.cursor = frame.cursor;
        this.picture.set('data:image/jpeg;base64,' + frame.jpeg);
      } else if (frame?.kind === 'waiting') {
        this.release();
        this.cursor = undefined;
        this.picture.set(null);
      }
    });
    inject(DestroyRef).onDestroy(() => this.release());
  }

  protected setVisible(visible: boolean): void {
    if (!visible) this.release();
    this.visible.set(visible);
  }

  protected selectChannel(channelId: string): void {
    this.release();
    this.cursor = undefined;
    this.picture.set(null);
    this.selected.set(channelId);
  }

  protected down(event: PointerEvent): void {
    if (event.button !== 0 || this.drag) return;
    const channelId = this.channelId();
    const windowId = this.cursor?.windowId;
    const point = this.point(event);
    if (!channelId || windowId === undefined || !point || !(event.currentTarget instanceof HTMLImageElement)) return;
    this.drag = { channelId, windowId, pointerId: event.pointerId, ...point };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
    this.context.sendNdiPreviewInput?.(channelId, { windowId, type: 'down', ...point });
  }

  protected move(event: PointerEvent): void {
    if (this.drag && this.drag.pointerId !== event.pointerId) return;
    if (event.timeStamp - this.lastMove < 30) return;
    const point = this.point(event);
    if (!point) return;
    this.lastMove = event.timeStamp;
    if (this.drag) Object.assign(this.drag, point);
    this.send('move', point);
  }

  protected up(event: PointerEvent): void {
    if (this.drag?.pointerId !== event.pointerId) return;
    const point = this.point(event);
    if (point) Object.assign(this.drag, point);
    this.release();
  }

  protected release(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = undefined;
    this.context.sendNdiPreviewInput?.(drag.channelId, {
      type: 'up', windowId: drag.windowId, x: drag.x, y: drag.y,
    });
  }

  protected wheel(event: WheelEvent): void {
    const point = this.point(event);
    if (!point || !this.cursor) return;
    event.preventDefault();
    const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1;
    this.send('wheel', { ...point, deltaX: event.deltaX * scale, deltaY: event.deltaY * scale });
  }

  private point(event: MouseEvent): Pick<NdiPreviewInput, 'x' | 'y'> | undefined {
    if (!(event.currentTarget instanceof HTMLImageElement)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    return { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
  }

  private send(type: NdiPreviewInput['type'], point: Omit<NdiPreviewInput, 'type' | 'windowId'>): void {
    const channelId = this.channelId();
    const windowId = this.cursor?.windowId;
    if (channelId && windowId !== undefined) {
      this.context.sendNdiPreviewInput?.(channelId, { type, windowId, ...point });
    }
  }
}
