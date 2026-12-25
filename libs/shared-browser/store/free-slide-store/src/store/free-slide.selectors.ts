import { createFeature, createSelector } from '@ngrx/store';
import { FreeSlideReducers } from './free-slide.reducers';

export const FreeSlideFeatureName = 'FreeSlide' as const;

export const freeSlideCastProcess = createFeature({
  name: FreeSlideFeatureName,
  reducer: FreeSlideReducers,
});

export const {
  selectFreeSlideCastingProcess,
  selectFreeSlideNavigateState,
  selectFreeSlideCastingPaused,
  selectFreeSlideCastingStarted,
  selectFreeSlideCastingFrozen,
  selectFreeSlideState,
  selectFreeSlideSelected,
  selectSlideTransitions,
  selectGlobalTransition,
} = freeSlideCastProcess;

// Select a complete frame from one state snapshot: separate RxJS subscriptions can
// otherwise combine a new casting process with navigation from the previous run.
export const selectFreeSlideCastingFrame = createSelector(
  selectFreeSlideCastingProcess,
  selectFreeSlideNavigateState,
  selectGlobalTransition,
  selectSlideTransitions,
  (process, navigate, globalTransition, slideTransitions) => {
    if (!process) return null;
    const slide = process.slides.find(slide => slide.id === navigate?.slide.id)
      ?? process.slides.find(slide => slide.id === process.slideId)
      ?? process.slides[process.fromIndex];
    return slide ? { slide, transition: slideTransitions.get(slide.id) ?? globalTransition } : null;
  }
);
