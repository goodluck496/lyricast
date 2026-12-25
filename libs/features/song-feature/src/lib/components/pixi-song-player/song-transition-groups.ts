import { SlideTransition, TRANSITION_PRESETS, TransitionType } from '@lyri-cast/entities';
import type { TranslationKey } from '@lyri-cast/common-browser';

const definitions: { type: TransitionType; backward: TransitionType; name: string; labelKey: TranslationKey }[] = [
  { type: 'none', backward: 'none', name: 'Без перехода', labelKey: 'freeSlides.transitions.groups.none' },
  { type: 'fade', backward: 'fade', name: 'Затухание', labelKey: 'freeSlides.transitions.groups.fade' },
  { type: 'slideLeft', backward: 'slideRight', name: 'Сдвиг по горизонтали', labelKey: 'freeSlides.transitions.groups.slideHorizontal' },
  { type: 'slideUp', backward: 'slideDown', name: 'Сдвиг по вертикали', labelKey: 'freeSlides.transitions.groups.slideVertical' },
  { type: 'zoomIn', backward: 'zoomOut', name: 'Масштабирование', labelKey: 'freeSlides.transitions.groups.zoom' },
  { type: 'flipHorizontal', backward: 'flipHorizontal', name: 'Переворот по горизонтали', labelKey: 'freeSlides.transitions.groups.flipHorizontal' },
  { type: 'flipVertical', backward: 'flipVertical', name: 'Переворот по вертикали', labelKey: 'freeSlides.transitions.groups.flipVertical' },
  { type: 'rotateIn', backward: 'rotateOut', name: 'Вращение', labelKey: 'freeSlides.transitions.groups.rotate' },
  { type: 'dissolve', backward: 'dissolve', name: 'Растворение', labelKey: 'freeSlides.transitions.groups.dissolve' },
  { type: 'wipeLeft', backward: 'wipeRight', name: 'Вытеснение по горизонтали', labelKey: 'freeSlides.transitions.groups.wipeHorizontal' },
  { type: 'wipeUp', backward: 'wipeDown', name: 'Вытеснение по вертикали', labelKey: 'freeSlides.transitions.groups.wipeVertical' },
];

export const SONG_TRANSITION_GROUPS = definitions.flatMap(definition => {
  const preset = TRANSITION_PRESETS.find(item => item.transition.type === definition.type);
  return preset ? [{ ...preset, name: definition.name, labelKey: definition.labelKey, value: definition.type, backward: definition.backward }] : [];
});

export function songTransitionGroup(type: TransitionType) {
  return SONG_TRANSITION_GROUPS.find(group => group.value === type || group.backward === type);
}

export function songTransitionInverted(type: TransitionType, configured: boolean | undefined): boolean {
  return configured ?? (songTransitionGroup(type)?.value !== type);
}

export function resolveSongTransition(transition: SlideTransition, inverted: boolean | undefined,
  direction: 'next' | 'prev'): SlideTransition {
  const group = songTransitionGroup(transition.type);
  if (!group) return transition;
  const reverse = songTransitionInverted(transition.type, inverted) !== (direction === 'prev');
  return { ...transition, type: reverse ? group.backward : group.value };
}
