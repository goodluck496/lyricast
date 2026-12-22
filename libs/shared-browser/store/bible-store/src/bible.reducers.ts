import { createReducer, on } from '@ngrx/store';
import { bibleInitialState, BibleState } from './bible.store';
import { BibleActions } from './bible.actions';
import { BibleVerse } from '@lyri-cast/entities';

export const BibleReducers = createReducer<BibleState>(
  bibleInitialState,
  on(BibleActions.selectLang, (state, data) => {
    return {
      ...state,
      selectedLang: data.lang,
    } satisfies BibleState;
  }),
  on(BibleActions.selectTranslate, (state, data) => {
    return {
      ...state,
      selectedTranslate: data.translate,
      selectedBook: null,
      selectedChapter: null,
      selectedChapterSections: [],
      selectedBibleVerse: null,
      selectedPrevOrNextVerse: null,
      castingPaused: true,
    } satisfies BibleState;
  }),
  on(BibleActions.setBooks, (state, data) => {
    return {
      ...state,
      books: data.data,
      castingPaused: true,
    } satisfies BibleState;
  }),
  on(BibleActions.setChapters, (state, data) => {
    return {
      ...state,
      chaptersOfBook: data.data,
    } satisfies BibleState;
  }),
  on(BibleActions.selectBook, (state, data) => {
    return {
      ...state,
      selectedBook: data.book,
      selectedChapter: null,
      selectedChapterSections: [],
      selectedBibleVerse: null,
      selectedPrevOrNextVerse: null,
      castingPaused: true,
      selectedVersesRange: null,
    } satisfies BibleState;
  }),
  on(BibleActions.chapterLoading, (state) => {
    return {
      ...state,
      chapterLoading: true,
    } satisfies BibleState;
  }),
  on(BibleActions.chapterLoaded, (state) => {
    return {
      ...state,
      chapterLoading: false,
    } satisfies BibleState;
  }),
  on(BibleActions.selectChapter, (state, data) => {
    return {
      ...state,
      selectedChapter: data.chapter,
      selectedBibleVerse: null,
      selectedPrevOrNextVerse: null,
      castingPaused: true,
      selectedPath: [
        ...state.selectedPath.slice(0, 1),
        data.chapter.number.toString(),
        '1',
      ],
      selectedVersesRange: null,
    } satisfies BibleState;
  }),
  on(BibleActions.selectChapterSection, (state, data) => {
    return {
      ...state,
      selectedChapterSections: data.chapterSection,
      selectedBibleVerse: null,
      selectedPrevOrNextVerse: null,
      castingPaused: true,
    } satisfies BibleState;
  }),
  on(BibleActions.selectBibleVerse, (state, data: BibleVerse) => {
    return {
      ...state,
      selectedBibleVerse: data,
      selectedPath: data.path,
    } satisfies BibleState;
  }),
  on(BibleActions.selectPrevOrNextVerse, (state, data) => {
    const section = state.selectedChapterSections[0];
    let verse: BibleVerse | null = null;
    if (section) {
      verse =
        section.content.find(
          (el) => el.path.toString() === data.path.toString()
        ) || null;
    }

    return {
      ...state,
      selectedBibleVerse: verse || state.selectedBibleVerse,
      selectedPrevOrNextVerse: data,
      selectedPath: data.path,
    } satisfies BibleState;
  }),
  on(BibleActions.startCasting, (state, data) => {
    return {
      ...state,
      castingProcess: data,
      castingProcessNavigate: null,
      castingAppearance: data.appearance ?? state.castingAppearance,
      secondaryTranslationSettings:
        data.secondarySettings ?? state.secondaryTranslationSettings,
      castingPaused: false,
    } satisfies BibleState;
  }),
  on(BibleActions.openCasting, (state, data) => {
    return {
      ...state,
      castingProcess: data,
      castingProcessNavigate: null,
      castingAppearance: data.appearance ?? state.castingAppearance,
      secondaryTranslationSettings:
        data.secondarySettings ?? state.secondaryTranslationSettings,
      castingPaused: false,
    } satisfies BibleState;
  }),
  on(BibleActions.stopCasting, (state) => {
    return {
      ...state,
      castingPaused: true,
      castingProcess: null,
      castingProcessNavigate: null,
    } satisfies BibleState;
  }),
  on(BibleActions.pauseCasting, (state) => {
    return {
      ...state,
      castingPaused: true,
    } satisfies BibleState;
  }),
  on(BibleActions.setFreezeCasting, (state, { frozen }) => {
    return {
      ...state,
      castingFrozen: frozen,
    } satisfies BibleState;
  }),
  on(BibleActions.castingProcessChange, (state, data) => {
    return {
      ...state,
      castingProcessNavigate: data,
    } satisfies BibleState;
  }),
  on(BibleActions.updateCastingAppearance, (state, data) => {
    return {
      ...state,
      castingAppearance: data,
    } satisfies BibleState;
  }),
  on(BibleActions.updateSecondaryTranslationSettings, (state, data) => {
    const enabled = data.enabled ?? state.secondaryTranslationSettings.enabled;

    return {
      ...state,
      secondaryTranslationSettings: {
        ...state.secondaryTranslationSettings,
        ...data,
        opacityPercent: Math.max(0, Math.min(100,
          data.opacityPercent ?? state.secondaryTranslationSettings.opacityPercent ?? 100)),
      },
      secondaryTranslationCache: enabled ? state.secondaryTranslationCache : {},
    } satisfies BibleState;
  }),
  on(BibleActions.setSecondaryTranslationChapter, (state, data) => {
    return {
      ...state,
      secondaryTranslationCache: {
        ...state.secondaryTranslationCache,
        [data.cacheKey]: data.sections,
      },
    } satisfies BibleState;
  }),
  on(BibleActions.clearSecondaryTranslationCache, (state) => {
    return {
      ...state,
      secondaryTranslationCache: {},
      secondaryTranslationSettings: {
        ...state.secondaryTranslationSettings,
        enabled: false,
      },
    } satisfies BibleState;
  }),
  on(BibleActions.changePath, (state, data) => {
    return {
      ...state,
      selectedPath: data.path,
    } satisfies BibleState;
  }),
  on(BibleActions.selectVersesRange, (state, { from, to }) => {
    return {
      ...state,
      selectedVersesRange: { from, to },
    } satisfies BibleState;
  }),
  on(BibleActions.resetVersesRange, (state) => {
    return {
      ...state,
      selectedVersesRange: null,
    } satisfies BibleState;
  })
);
