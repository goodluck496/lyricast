import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ButtonDirective } from 'primeng/button';
import { Store } from '@ngrx/store';
import { SerializedState, Slide, SlideDto } from '@lyri-cast/entities';
import { Actions } from '@ngrx/effects';
import {
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
} from '@angular/forms';
import { PageContainerComponent } from '@lyri-cast/ui-lib';
import {
  FreeSlidePages,
  I18nService,
  PAGE_CONTAINER_TEMPLATES,
  Pages,
  TranslatePipe,
  presenterCommand,
} from '@lyri-cast/common-browser';
import { FreeSlideService } from './free-slide.service';
import { InputTextModule } from 'primeng/inputtext';
import {
  catchError,
  combineLatest,
  debounceTime,
  filter,
  first,
  firstValueFrom,
  fromEvent,
  merge,
  of,
  Subject,
  take,
  takeUntil,
  timeout,
  withLatestFrom,
} from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PreviewSlideComponent } from '../../components/preview-slide/preview-slide.component';
import { FreeSlideSidebarComponent } from '../../components/free-slide-sidebar/free-slide-sidebar.component';
import {
  FreeSlideActions,
  FreeSlideActionsEnum,
  selectFreeSlideCastingProcess,
  selectFreeSlideCastingStarted,
  selectFreeSlideNavigateState,
  selectFreeSlideSelected,
} from '@lyri-cast/free-slide-store';
import {
  AssetStorageService,
  BrushNode,
  PixiSlideEditorV2Component,
  ShapeNode,
  TextNode,
} from '@lyri-cast/form';
import { ActivatedRoute, Router } from '@angular/router';
import { FreeSlideApiService } from '@lyri-cast/free-slide';
import { ConfirmationService, PrimeTemplate } from 'primeng/api';
import { Ripple } from 'primeng/ripple';
import { ConfirmPopupModule } from 'primeng/confirmpopup';
import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { NgScrollbar } from 'ngx-scrollbar';
import { CtrlDragCopyDirective } from '../../directives/ctrl-drag-copy.directive';
import { SelectModule } from 'primeng/select';
import { PopoverModule } from 'primeng/popover';
import { filterEmpty } from '@lyri-cast/common';
import { PptxFacadeService } from '../../services/pptx-facade.service';
import {
  PptxProgressDialogComponent,
  PptxProgressState,
} from '../../components/pptx-progress-dialog/pptx-progress-dialog.component';

type SlideNavigationContext = {
  castingStarted: boolean;
  process: { slides: Slide[]; fromIndex: number } | null;
  navigate: { index?: number } | null;
};

@Component({
  selector: 'lyri-free-slide',
  standalone: true,
  imports: [
    CommonModule,
    ButtonDirective,
    FormsModule,
    ReactiveFormsModule,
    PageContainerComponent,
    InputTextModule,
    PreviewSlideComponent,
    FreeSlideSidebarComponent,
    PixiSlideEditorV2Component,
    PrimeTemplate,
    Ripple,
    DragDropModule,
    CdkScrollable,
    NgScrollbar,
    CtrlDragCopyDirective,
    PopoverModule,
    SelectModule,
    PptxProgressDialogComponent,
    ConfirmPopupModule,
    TranslatePipe,
  ],
  templateUrl: './free-slide.component.html',
  styleUrl: './free-slide.component.scss',
  providers: [FreeSlideService, ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FreeSlideComponent implements AfterViewInit {
  cdr = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(FreeSlideApiService);
  store = inject(Store);
  actions$ = inject(Actions);
  slideService = inject(FreeSlideService);
  destroyRef = inject(DestroyRef);
  assetStorage = inject(AssetStorageService);
  private readonly pptxFacade = inject(PptxFacadeService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly i18n = inject(I18nService);

  containerPagePath: (string | Pages)[] = [];

  changePresentation$ = new Subject<void>();

  private initKeyboardControl() {
    fromEvent<KeyboardEvent>(window, 'keydown')
      .pipe(
        takeUntil(this.changePresentation$),
        takeUntilDestroyed(this.destroyRef),
        withLatestFrom(
          this.store.select(selectFreeSlideCastingStarted),
          this.store.select(selectFreeSlideCastingProcess),
          this.store.select(selectFreeSlideNavigateState)
        )
      )
      .subscribe(([event, castingStarted, process, navigate]) => {
        this.onPresenterKey(event, { castingStarted, process, navigate });
      });
  }

  isActivePage(): boolean {
    return this.router.isActive(this.$pagePath().join('/'), {
      paths: 'exact', queryParams: 'ignored', fragment: 'ignored', matrixParams: 'ignored',
    });
  }

  onPresenterKey(event: KeyboardEvent, context: SlideNavigationContext): void {
    // Route reuse keeps this listener alive after the editor is detached.
    if (!this.isActivePage()) return;
    const command = presenterCommand(event);
    if (!command || command === 'blackout') return;
    event.preventDefault();
    switch (command) {
      case 'prev': case 'next': this.onNavigateByKeyboard(command, context); break;
      case 'start': this.onStartCastingByKeyboard(); break;
      case 'pause': this.store.dispatch(FreeSlideActions[FreeSlideActionsEnum.pauseCasting]()); break;
    }
  }

  private onStartCastingByKeyboard() {
    this.slideService.saveCompleted$.pipe(take(1)).subscribe(() => {
      this.store
        .select(selectFreeSlideSelected)
        .pipe(filterEmpty(), take(1))
        .subscribe((slide) => {
          const currentSlides = this.slideService.slides$.value;
          this.store.dispatch(
            FreeSlideActions[FreeSlideActionsEnum.openCasting]({
              slideId: slide.id,
              slides: currentSlides,
              fromIndex: slide.index,
            })
          );
        });
    });

    this.slideService.requestSaveCurrentSlide$.next();
  }

  private onNavigateByKeyboard(
    dir: 'prev' | 'next',
    ctx: SlideNavigationContext
  ) {
    if (ctx.castingStarted && ctx.process?.slides?.length) {
      const currentIndex =
        typeof ctx.navigate?.index === 'number'
          ? ctx.navigate.index
          : ctx.process.fromIndex;

      const nextIndex = dir === 'next' ? currentIndex + 1 : currentIndex - 1;
      const boundedIndex = Math.max(
        0,
        Math.min(nextIndex, ctx.process.slides.length - 1)
      );
      const nextSlide = ctx.process.slides[boundedIndex];
      if (!nextSlide) {
        return;
      }

      // While casting, keyboard navigation should also update the editor and preview.
      // onSelectSlide() already keeps store selection and casting navigation in sync.
      void this.onSelectSlide(nextSlide);
      return;
    }

    const nextIndex =
      dir === 'next' ? this.currentSlideIndex + 1 : this.currentSlideIndex - 1;
    const slide = this.slideService.getSlideByIndex(nextIndex);
    if (slide) {
      void this.onSelectSlide(slide);
    }
  }

  @ViewChild(PixiSlideEditorV2Component)
  pixiEditor!: PixiSlideEditorV2Component;
  @ViewChild(CtrlDragCopyDirective)
  ctrlCopyDir?: CtrlDragCopyDirective;

  slideForm = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
  });

  currentSlideId = '';
  loadedSlideId = '';
  currentSlideIndex = 1;

  slides$ = this.slideService.slides$.asObservable();

  presentationId = signal<string>('');
  exportProgress = signal<PptxProgressState | null>(null);

  $pagePath = computed(() => [
    Pages.MAIN,
    Pages.FREE_SLIDE_FEATURE,
    FreeSlidePages.SLIDE,
    this.presentationId(),
  ]);

  private saveTrigger$ = new Subject<void>();
  private previewTrigger$ = new Subject<void>();
  private savedEditorState?: string;
  private pendingSave = Promise.resolve();
  private selectionVersion = 0;
  private isLoadingSlideIntoEditor = false;

  private loadVersion = 0;

  private async waitForEditorReady(timeoutMs = 5000): Promise<boolean> {
    const start = Date.now();
    return await new Promise<boolean>((resolve) => {
      const check = () => {
        if (this.pixiEditor && this.pixiEditor.app) return resolve(true);
        if (Date.now() - start > timeoutMs) return resolve(false);
        setTimeout(check, 30);
      };
      check();
    });
  }

  private async updateLivePreview() {
    try {
      if (!this.pixiEditor || this.isLoadingSlideIntoEditor) return;
      const version = this.loadVersion;
      const slideId = this.loadedSlideId || this.currentSlideId;
      // Более высокое разрешение превью для сайдбара
      const blob = await this.pixiEditor.generateSnapshot({ resolution: 0.6 });
      if (
        version !== this.loadVersion ||
        slideId !== (this.loadedSlideId || this.currentSlideId)
      ) {
        return;
      }
      if (blob) {
        const url = URL.createObjectURL(blob);
        this.slideService.setLivePreviewObjectUrl(url);
      }
    } catch {
      return;
    }
  }

  private async waitForEditorBackgroundAssets(
    state: SerializedState,
    version: number,
    timeoutMs = 2500
  ): Promise<void> {
    const expectedAssetIds = state.nodes
      .map((node) => ('bgAssetId' in node ? node.bgAssetId : undefined))
      .filter((assetId): assetId is string => !!assetId);

    if (!expectedAssetIds.length || !this.pixiEditor) {
      return;
    }

    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      if (version !== this.loadVersion || !this.pixiEditor) {
        return;
      }

      const loadedAssetIds = new Set<string>();
      const nodes = this.pixiEditor.store.snapshot((snapshot) => snapshot.nodes);

      for (const nodeState of Object.values(nodes)) {
        const bgAssetId = this.readNodeBackgroundAssetId(nodeState.ref);
        if (bgAssetId) {
          loadedAssetIds.add(bgAssetId);
        }
      }

      if (expectedAssetIds.every((assetId) => loadedAssetIds.has(assetId))) {
        return;
      }

      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
    }
  }

  private readNodeBackgroundAssetId(node: unknown): string | undefined {
    if (node instanceof TextNode) {
      return node.backgroundImageUrl;
    }

    if (node instanceof ShapeNode || node instanceof BrushNode) {
      return node.bgAssetId;
    }

    return undefined;
  }

  async onExportPptx() {
    let presentationName = 'Presentation';
    this.slideService.currentPresentation$
      .pipe(take(1))
      .subscribe((presentation) => {
        if (presentation.title) {
          presentationName = presentation.title;
        }
      });

    const stepReadData = this.i18n.t('freeSlides.pptx.stepReadData');
    const stepPrepareSlides = this.i18n.t('freeSlides.pptx.stepPrepareSlides');
    const stepExport = this.i18n.t('freeSlides.pptx.stepExport');

    this.exportProgress.set({
      busy: true,
      fileName: presentationName,
      percent: 10,
      message: this.i18n.t('freeSlides.pptx.preparingExport'),
      steps: [
        { label: stepReadData, status: 'active' },
        { label: stepPrepareSlides, status: 'pending' },
        { label: stepExport, status: 'pending' },
      ],
    });
    this.cdr.markForCheck();

    try {
      const saveCompleted = firstValueFrom(
        this.slideService.saveCompleted$.pipe(
          take(1),
          timeout(3000),
          catchError(() => of(undefined))
        )
      );
      this.slideService.requestSaveCurrentSlide$.next();
      await saveCompleted;

      this.exportProgress.update((prev) =>
        prev
          ? {
              ...prev,
              percent: 30,
              message: this.i18n.t('freeSlides.pptx.processingSlides'),
              steps: [
                { label: stepReadData, status: 'done' },
                { label: stepPrepareSlides, status: 'active' },
                { label: stepExport, status: 'pending' },
              ],
            }
          : prev
      );

      const states = Array.from(this.slideService.slidesMap.values())
        .sort((a, b) => a.index - b.index)
        .map((slide) => this.parseSerializedState(slide.content))
        .filter((state): state is SerializedState => !!state);

      this.exportProgress.update((prev) =>
        prev
          ? {
              ...prev,
              percent: 60,
              message: this.i18n.t('freeSlides.pptx.generatingFile'),
              steps: [
                { label: stepReadData, status: 'done' },
                { label: stepPrepareSlides, status: 'done' },
                { label: stepExport, status: 'active' },
              ],
            }
          : prev
      );

      const blob = await firstValueFrom(
        this.pptxFacade.exportPptx(presentationName, states)
      );
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${presentationName}.pptx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 5000);

      this.exportProgress.update((prev) =>
        prev
          ? {
              ...prev,
              busy: false,
              percent: 100,
              message: this.i18n.t('freeSlides.pptx.exportDone'),
              steps: [
                { label: stepReadData, status: 'done' },
                { label: stepPrepareSlides, status: 'done' },
                { label: stepExport, status: 'done' },
              ],
            }
          : prev
      );

      setTimeout(() => {
        this.closeExportProgress();
      }, 700);
    } catch (err) {
      console.error('Failed to export PPTX', err);
      this.exportProgress.update((prev) =>
        prev
          ? {
              ...prev,
              busy: false,
              percent: 100,
              message: this.i18n.t('freeSlides.pptx.exportError'),
              steps: prev.steps.map((step) =>
                step.status === 'active' ? { ...step, status: 'error' } : step
              ),
            }
          : prev
      );
    }
  }

  closeExportProgress() {
    const current = this.exportProgress();
    if (current && !current.busy) {
      this.exportProgress.set(null);
      this.cdr.markForCheck();
    }
  }

  private parseSerializedState(content: string): SerializedState | null {
    if (!content) {
      return null;
    }

    try {
      const state: SerializedState = JSON.parse(content);
      return state;
    } catch {
      return null;
    }
  }

  async onAddNewSlide() {
    const newSlide = this.slideService.addSlide();
    await this.onSelectSlide(newSlide);
  }

  async onSelectSlide(slide: SlideDto | Slide) {
    const selection = ++this.selectionVersion;
    // Record the user's choice before saving the old editor: a quick Start must
    // not read the previous slide from the store while that save is pending.
    this.store.dispatch(FreeSlideActions[FreeSlideActionsEnum.selectSlide](slide));
    // Автосохранение текущего слайда перед переключением
    if (
      this.loadedSlideId &&
      this.pixiEditor &&
      this.loadedSlideId !== slide.id
    ) {
      await this.onSaveSlide({
        isNavigatingAway: true,
        slideId: this.loadedSlideId,
      });
    } else if (this.currentSlideId === slide.id) {
      return;
    }

    if (selection !== this.selectionVersion) return;

    this.slideForm.patchValue({ name: slide.name }, { emitEvent: false });
    this.slideForm.markAsPristine();

    this.currentSlideId = slide.id;
    this.currentSlideIndex = slide.index;
    this.loadedSlideId = '';
    this.savedEditorState = undefined;
    this.slideService.setLivePreviewObjectUrl(null);

    this.slideService.notifyUiUpdate();
    this.cdr.markForCheck();

    // Новая версия загрузки — всё, что было запущено до этого, считается устаревшим
    const version = ++this.loadVersion;
    this.isLoadingSlideIntoEditor = true;

    // Дожидаемся инициализации PixiJS перед очисткой/десериализацией
    const ready = await this.waitForEditorReady();
    if (version !== this.loadVersion) {
      return;
    }

    if (this.pixiEditor && ready && this.pixiEditor.app) {
      this.pixiEditor.clearAllNodes();
      if (slide.content) {
        try {
          const slideData = JSON.parse(slide.content) as SerializedState;

          // Restore aspect ratio BEFORE deserializing nodes
          if (slideData.aspectRatio) {
            this.pixiEditor.onAspectRatioChange(slideData.aspectRatio);
          }

          // Preload assets so text/metrics are ready before layout
          await this.pixiEditor.serializer.preloadAssets(slideData);
          if (version !== this.loadVersion) {
            return;
          }

          // Clear current nodes to avoid races when switching quickly
          this.pixiEditor.clearAllNodes();
          this.pixiEditor.serializer.deserializeState(slideData);
          this.pixiEditor.sceneViewport.updateSceneBounds();
          await this.waitForEditorBackgroundAssets(slideData, version);

          if (version !== this.loadVersion) {
            return;
          }

          // После десериализации прогоняем layout для всех текстовых нод,
          // но делаем это асинхронно и с защитой от гонок.
          void (async () => {
            if (version !== this.loadVersion) return;
            await this.pixiEditor.fitAllTextNodes();
          })();
        } catch (e) {
          if (version !== this.loadVersion) return;
          console.error('Error parsing slide data, clearing editor', e);
          this.pixiEditor.clearAllNodes();
        }
      }

      this.savedEditorState = this.editorContentKey(this.pixiEditor.serializer.serializeState());
      this.loadedSlideId = slide.id;
    }
    this.isLoadingSlideIntoEditor = false;

    this.store
      .select(selectFreeSlideCastingStarted)
      .pipe(take(1))
      .subscribe((started) => {
        if (!started) {
          return;
        }
        this.store.dispatch(
          FreeSlideActions[FreeSlideActionsEnum.slideNavigate]({
            slide: slide,
            index: slide.index,
          })
        );
      });
  }

  private editorContentKey(state: SerializedState): string {
    // Viewport dimensions and measured font size can change without an edit.
    return JSON.stringify({
      aspectRatio: state.aspectRatio,
      zoom: state.zoom,
      nodes: state.nodes.map((node) => node.type === 'text'
        ? { ...node, actualFontSize: undefined }
        : node),
    });
  }

  async onSaveSlide(
    options: { isNavigatingAway?: boolean; slideId?: string } = {}
  ) {
    const targetSlideId = options.slideId || this.loadedSlideId;
    const save = this.pendingSave.then(() => this.saveLoadedSlide(targetSlideId, options));
    this.pendingSave = save.catch((error) => {
      console.error('[FreeSlide] Failed to save slide', error);
    });

    await save;
    this.slideService.saveCompleted$.next();
  }

  private async saveLoadedSlide(
    targetSlideId: string,
    options: { isNavigatingAway?: boolean }
  ): Promise<void> {
    if (!this.pixiEditor || !targetSlideId || targetSlideId !== this.loadedSlideId
      || this.isLoadingSlideIntoEditor) {
      return;
    }

    const currentSlide = this.slideService.slidesMap.get(targetSlideId);
    if (!currentSlide) return;

    const editorState = this.pixiEditor.serializer.serializeState();
    const contentKey = this.editorContentKey(editorState);
    const contentChanged = contentKey !== this.savedEditorState;
    const name = this.slideForm.getRawValue().name;
    if (!contentChanged && name === currentSlide.name) {
      this.slideForm.markAsPristine();
      return;
    }

    const oldAssetId = currentSlide.previewAssetId;
    let assetId = oldAssetId;
    let previewSaved = false;
    if (contentChanged) {
      const blob = await this.pixiEditor.generateSnapshot({ resolution: 0.6 });
      if (this.loadedSlideId !== targetSlideId) return;
      if (blob) {
        assetId = await this.assetStorage.saveAsset(blob, 'image/jpeg', undefined, 'preview');
        previewSaved = true;
        if (this.loadedSlideId !== targetSlideId) return;
      }
    }

    const latestSlide = this.slideService.slidesMap.get(targetSlideId);
    if (!latestSlide) return;

    const slidePayload: Slide = {
      ...latestSlide,
      name,
      content: contentChanged ? JSON.stringify(editorState) : latestSlide.content,
      previewAssetId: assetId,
    };

    this.slideService.updateSlide(slidePayload, {
      suppressUiUpdate: !!options.isNavigatingAway,
    });
    // If snapshot generation was unavailable, retry it on the next save.
    if (!contentChanged || previewSaved) {
      this.savedEditorState = contentKey;
    }
    if (this.slideForm.getRawValue().name === name) {
      this.slideForm.markAsPristine();
    }

    if (oldAssetId && oldAssetId !== assetId
      && !this.isAssetUsedByPreviewOrContent(oldAssetId, targetSlideId)) {
      try {
        await this.assetStorage.deleteAsset(oldAssetId);
      } catch (error) {
        console.warn('[FreeSlide] Failed to delete old preview asset', error);
      }
    }

    // Live-sync logic: if casting is active for this slide, dispatch an update.
    if (!options.isNavigatingAway) {
      combineLatest([
        this.store.select(selectFreeSlideNavigateState),
        this.store.select(selectFreeSlideCastingProcess),
      ])
        .pipe(take(1))
        .subscribe(([navigate, process]) => {
          if (!process) return; // Not casting

          // Determine the ID of the slide currently on the casting screen
          let castedSlideId: string | undefined;
          if (navigate?.slide) {
            castedSlideId = navigate.slide.id;
          } else {
            // If no navigation has happened, the casted slide is the initial one
            castedSlideId = process.slides[process.fromIndex]?.id;
          }

          // If the slide we just saved is the one on the casting screen, dispatch the update
          if (castedSlideId === targetSlideId) {
            const liveSyncEnabled = this.slideService.liveSyncEnabled$.value;

            if (liveSyncEnabled) {
              this.store.dispatch(
                FreeSlideActions[FreeSlideActionsEnum.liveUpdateSlide]({
                  slide: slidePayload,
                })
              );
            }
          }
        });
    }
  }

  async onDuplicateSlide() {
    // 1. Ensure the current state is saved so we copy the latest version.
    await this.onSaveSlide({
      slideId: this.loadedSlideId || this.currentSlideId,
    });

    const originalSlide = this.slideService.slidesMap.get(this.currentSlideId);
    if (!originalSlide) return;

    // --- New Naming Logic ---
    const baseName = originalSlide.name.replace(
      /\s*\(\s*copy(\s\d+)?\s*\)$/,
      ''
    );
    let newName = `${baseName} (copy)`;
    let copyNum = 2;
    const allNames = new Set(
      Array.from(this.slideService.slidesMap.values()).map((s) => s.name)
    );
    while (allNames.has(newName)) {
      newName = `${baseName} (copy ${copyNum})`;
      copyNum++;
    }
    // --- End New Naming Logic ---

    const duplicatedData: Partial<SlideDto> = {
      ...originalSlide,
      name: newName,
    };

    const newSlide = this.slideService.addSlide(duplicatedData);
    await this.onSelectSlide(newSlide);
  }

  protected readonly deleteSlideError = signal(false);
  protected deletePopupPosition: Record<string, string> = {};

  protected confirmDeleteSlide(slide: Slide, event: MouseEvent): void {
    if (!(event.currentTarget instanceof HTMLElement)) return;

    const button = event.currentTarget.getBoundingClientRect();
    this.deletePopupPosition = {
      '--slide-delete-anchor-x': `${button.left + button.width / 2}px`,
      '--slide-delete-anchor-y': `${button.top}px`,
    };

    this.confirmationService.confirm({
      key: 'delete-slide',
      target: event.currentTarget,
      message: this.i18n.t('freeSlides.confirmDeleteSlide', {
        name: slide.name,
      }),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: this.i18n.t('common.delete'),
      rejectLabel: this.i18n.t('common.cancel'),
      acceptButtonProps: { severity: 'danger' },
      accept: () => void this.deleteSlide(slide.id),
    });
  }

  private async deleteSlide(slideId: string): Promise<void> {
    await this.pendingSave;

    const slides = this.slideService.slidesMap;
    const slide = slides.get(slideId);
    if (!slide || slides.size < 2) return;

    const adjacent = this.slideService.getSlideByIndex(slide.index + 1)
      ?? this.slideService.getSlideByIndex(slide.index - 1);
    const presentationId = this.presentationId();
    this.deleteSlideError.set(false);
    try {
      await this.slideService.removeSlide(slideId);
    } catch {
      if (this.presentationId() === presentationId) this.deleteSlideError.set(true);
      return;
    }
    if (this.presentationId() !== presentationId || this.destroyRef.destroyed) return;

    if (slideId === this.currentSlideId) {
      const nextSlide = adjacent && this.slideService.slidesMap.get(adjacent.id);
      if (nextSlide) await this.onSelectSlide(nextSlide);
    } else {
      const selected = this.slideService.slidesMap.get(this.currentSlideId);
      if (selected) this.currentSlideIndex = selected.index;
      this.cdr.markForCheck();
    }

    const assetId = slide.previewAssetId;
    if (assetId && !this.isAssetUsedByPreviewOrContent(assetId, slideId)) {
      try {
        await this.assetStorage.deleteAsset(assetId);
      } catch (error) {
        console.warn('[FreeSlide] Failed to delete preview asset on slide deletion', error);
      }
    }
  }

  protected async onResetSlide(slide: Slide): Promise<void> {
    if (slide.id !== this.loadedSlideId) {
      await this.onSelectSlide(slide);
    }
    if (this.pixiEditor && this.loadedSlideId === slide.id) {
      this.pixiEditor.clearAllNodes();
      await this.onSaveSlide({ slideId: slide.id });
    }
  }

  onApplyTextStylesToAll(payload: { styles: any, event: Event }) {
    this.confirmationService.confirm({
      target: payload.event.target as EventTarget,
      message:
        'Вы уверены, что хотите применить эти стили текста ко всем слайдам?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Да',
      rejectLabel: 'Отмена',
      accept: () => {
        const styles = payload.styles;
        const slides = Array.from(this.slideService.slidesMap.values());
        for (const slide of slides) {
          if (!slide.content) continue;
          try {
            const data = JSON.parse(slide.content) as SerializedState;
            let changed = false;
            data.nodes.forEach((node: any) => {
              if (node.type === 'text') {
                node.style = { ...node.style, ...styles };
                if (styles.actualFontSize !== undefined) {
                  node.actualFontSize = styles.actualFontSize;
                }
                changed = true;
              }
            });
            if (changed) {
              const htmlString = JSON.stringify(data);
              this.slideService.updateSlide({
                id: slide.id,
                content: htmlString,
              });
              if (slide.id === this.currentSlideId && this.pixiEditor) {
                // If the current slide is updated, reload it into the editor
                this.onSelectSlide(slide);
              }
            }
          } catch (e) {
            console.error(
              '[FreeSlide] Failed to apply styles to slide',
              slide.id,
              e
            );
          }
        }
      },
    });
  }
  saveCurrentSlide() {
    if (this.pixiEditor && (this.loadedSlideId || this.currentSlideId)) {
      this.onSaveSlide({ slideId: this.loadedSlideId || this.currentSlideId });
    }
  }

  initSubscriptions() {
    // Сброс состояния кастинга при инициализации free-slide фичи
    this.store.dispatch(FreeSlideActions[FreeSlideActionsEnum.stopCasting]());

    // Подписка на запросы сохранения текущего слайда (например, перед трансляцией)
    this.slideService.requestSaveCurrentSlide$
      .pipe(
        takeUntil(this.changePresentation$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.onSaveSlide();
      });

    // Единый триггер для автосохранения
    this.saveTrigger$
      .pipe(
        debounceTime(800),
        takeUntil(this.changePresentation$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.onSaveSlide();
      });

    // Быстрый превью-апдейт (без записи в БД), чтобы sidebar обновлялся почти мгновенно
    this.previewTrigger$
      .pipe(
        debounceTime(80),
        takeUntil(this.changePresentation$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.updateLivePreview();
      });

    // При изменении названия слайда - запускаем триггер сохранения
    this.slideForm.valueChanges
      .pipe(
        takeUntil(this.changePresentation$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.saveTrigger$.next();
      });

    // При любом изменении в редакторе - запускаем триггер сохранения
    setTimeout(() => {
      if (this.pixiEditor) {
        merge(this.pixiEditor.history.commandExecuted$, this.pixiEditor.change$)
          .pipe(
            takeUntil(this.changePresentation$),
            takeUntilDestroyed(this.destroyRef)
          )
          .subscribe(() => {
            if (this.isLoadingSlideIntoEditor) return;
            this.previewTrigger$.next();
            this.saveTrigger$.next();
          });
      }
    }, 200);

    // Даём время на инициализацию PixiJS редактора перед загрузкой первого слайда
    this.slides$
      .pipe(first(), takeUntil(this.changePresentation$))
      .subscribe((slides) => {
        const firstSlide = slides[0];
        if (firstSlide) {
          // Небольшая задержка для завершения инициализации PixiJS
          setTimeout(async () => {
            await this.onSelectSlide(firstSlide);
          }, 150);
        }
      });

    this.initKeyboardControl();
  }

  ngAfterViewInit() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((paramsMap) => {
        const presentationId = paramsMap.get('id');
        if (presentationId) {
          // Fire and forget; updateSlideInService handles async save-before-switch
          this.updateSlideInService(presentationId);
        }
      });
  }

  async updateSlideInService(presentationId: string) {
    // Save current slide immediately to avoid losing debounced changes (e.g., title)
    if ((this.loadedSlideId || this.currentSlideId) && this.pixiEditor) {
      await this.onSaveSlide({
        isNavigatingAway: true,
        slideId: this.loadedSlideId || this.currentSlideId,
      });
    }
    this.selectionVersion++;
    this.loadVersion++;
    this.loadedSlideId = '';
    this.currentSlideId = '';
    this.savedEditorState = undefined;
    this.changePresentation$.next();
    this.slideService.clear(); // Synchronously clear the state before async operations

    this.presentationId.set(presentationId);
    this.containerPagePath = [
      Pages.FREE_SLIDE,
      FreeSlidePages.SLIDE,
      presentationId,
    ];
    this.cdr.markForCheck();

    this.api
      .getById(presentationId)
      .pipe(first(), takeUntilDestroyed(this.destroyRef))
      .subscribe((presentation) => {
        this.slideService.setPresentation(presentation);
        this.initSubscriptions();

        const firstSlide = presentation.slides[0];
        if (firstSlide) {
          this.onSelectSlide(firstSlide);
        }

        this.cdr.detectChanges();
      });
  }

  onSlideStripWheel(event: WheelEvent): void {
    const strip = event.currentTarget;
    if (!(strip instanceof HTMLElement)) return;
    if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY)
      || strip.scrollWidth <= strip.clientWidth) {
      return;
    }

    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? strip.clientWidth : 1;
    event.preventDefault();
    strip.scrollLeft += event.deltaY * unit;
  }

  onSlidesDrop(event: CdkDragDrop<any>) {
    const isCopy =
      this.ctrlCopyDir?.isCtrlPressed() ??
      (
        event.event as
          | MouseEvent
          | PointerEvent
          | KeyboardEvent
          | undefined as any
      )?.ctrlKey === true;
    const prevIndex = event.previousIndex;
    const currIndex = event.currentIndex;
    if (prevIndex === currIndex && !isCopy) return;

    if (isCopy) {
      this.slideService.copySlide(prevIndex, currIndex);
    } else {
      this.slideService.reorderSlides(prevIndex, currIndex);
    }

    const selected = this.slideService.slidesMap.get(this.currentSlideId);
    if (selected) {
      this.currentSlideIndex = selected.index;
      this.cdr.markForCheck();
    }
  }

  private isAssetUsedByPreviewOrContent(
    assetId: string,
    excludePreviewSlideId?: string
  ): boolean {
    return Array.from(this.slideService.slidesMap.values()).some((slide) => {
      const isUsedAsPreview =
        slide.id !== excludePreviewSlideId && slide.previewAssetId === assetId;
      return isUsedAsPreview || this.contentUsesAsset(slide.content, assetId);
    });
  }

  private contentUsesAsset(
    content: string | undefined,
    assetId: string
  ): boolean {
    if (!content) {
      return false;
    }

    try {
      return this.valueUsesAsset(JSON.parse(content), assetId);
    } catch {
      return false;
    }
  }

  private valueUsesAsset(value: unknown, assetId: string): boolean {
    if (Array.isArray(value)) {
      return value.some((item) => this.valueUsesAsset(item, assetId));
    }

    if (!this.isRecord(value)) {
      return false;
    }

    return Object.entries(value).some(([key, child]) => {
      if (
        (key === 'assetId' || key === 'bgAssetId' || key === 'audioAssetId') &&
        typeof child === 'string' &&
        child === assetId
      ) {
        return true;
      }

      return this.valueUsesAsset(child, assetId);
    });
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }

  protected readonly PAGE_CONTAINER_TEMPLATES = PAGE_CONTAINER_TEMPLATES;
  protected readonly Pages = Pages;
  protected readonly FreeSlidePages = FreeSlidePages;
  protected readonly window = window;
}
