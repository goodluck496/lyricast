import { Slide } from '@lyri-cast/entities';
import { FreeSlideActions, FreeSlideActionsEnum } from './free-slide.actions';
import { FreeSlideReducers, freeSlideInitialState } from './free-slide.reducers';
import { FreeSlideFeatureName, selectFreeSlideCastingFrame } from './free-slide.selectors';

const slides: Slide[] = Array.from({ length: 5 }, (_, index) => ({
  id: `slide-${index + 1}`, index, name: `Slide ${index + 1}`, content: '{}',
  previewAssetId: '', groupId: 0, createdAt: 0,
}));
const start = (index: number) => ({ slideId: slides[index].id, slides, fromIndex: index });

describe('Free slide casting sessions', () => {
  it('starts slide 2 after stopping slide 5 instead of retaining old navigation', () => {
    let state = FreeSlideReducers(freeSlideInitialState, FreeSlideActions[FreeSlideActionsEnum.startCasting](start(4)));
    state = FreeSlideReducers(state, FreeSlideActions[FreeSlideActionsEnum.slideNavigate]({ slide: slides[4], index: 4 }));
    state = FreeSlideReducers(state, FreeSlideActions[FreeSlideActionsEnum.stopCasting]());
    expect(state.freeSlideNavigateState).toBeNull();
    state = FreeSlideReducers(state, FreeSlideActions[FreeSlideActionsEnum.selectSlide](slides[1]));
    state = FreeSlideReducers(state, FreeSlideActions[FreeSlideActionsEnum.openCasting](start(1)));
    expect(selectFreeSlideCastingFrame({ [FreeSlideFeatureName]: state })?.slide.id).toBe('slide-2');
    state = FreeSlideReducers(state, FreeSlideActions[FreeSlideActionsEnum.startCasting](start(1)));
    expect(selectFreeSlideCastingFrame({ [FreeSlideFeatureName]: state })?.slide.id).toBe('slide-2');
  });

  it('clears old navigation even when starting again without a stop event', () => {
    const previous = { ...freeSlideInitialState, freeSlideNavigateState: { slide: slides[4], index: 4 } };
    for (const action of [FreeSlideActions[FreeSlideActionsEnum.openCasting](start(1)), FreeSlideActions[FreeSlideActionsEnum.startCasting](start(1))]) {
      const state = FreeSlideReducers(previous, action);
      expect(state.freeSlideNavigateState).toBeNull();
      expect(selectFreeSlideCastingFrame({ [FreeSlideFeatureName]: state })?.slide.id).toBe('slide-2');
    }
  });

  it('uses current content for navigation and rejects a slide from another presentation', () => {
    let state = FreeSlideReducers(freeSlideInitialState, FreeSlideActions[FreeSlideActionsEnum.startCasting](start(1)));
    state = FreeSlideReducers(state, FreeSlideActions[FreeSlideActionsEnum.slideNavigate]({ slide: slides[4], index: 4 }));
    const updated = { ...slides[4], content: 'new content' };
    state = FreeSlideReducers(state, FreeSlideActions[FreeSlideActionsEnum.liveUpdateSlide]({ slide: updated }));
    expect(selectFreeSlideCastingFrame({ [FreeSlideFeatureName]: state })?.slide).toEqual(updated);
    state = { ...state, freeSlideNavigateState: { slide: { ...slides[4], id: 'other-deck' }, index: 4 } };
    expect(selectFreeSlideCastingFrame({ [FreeSlideFeatureName]: state })?.slide.id).toBe('slide-2');
  });
});
