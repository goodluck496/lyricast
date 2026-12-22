import { SlideTransition, TRANSITION_PRESETS, TransitionType } from '@lyri-cast/entities';

const definitions: { type: TransitionType; backward: TransitionType; name: string }[] = [
  { type: 'none', backward: 'none', name: 'Без перехода' },
  { type: 'fade', backward: 'fade', name: 'Затухание' },
  { type: 'slideLeft', backward: 'slideRight', name: 'Сдвиг по горизонтали' },
  { type: 'slideUp', backward: 'slideDown', name: 'Сдвиг по вертикали' },
  { type: 'zoomIn', backward: 'zoomOut', name: 'Масштабирование' },
  { type: 'flipHorizontal', backward: 'flipHorizontal', name: 'Переворот по горизонтали' },
  { type: 'flipVertical', backward: 'flipVertical', name: 'Переворот по вертикали' },
  { type: 'rotateIn', backward: 'rotateOut', name: 'Вращение' },
  { type: 'dissolve', backward: 'dissolve', name: 'Растворение' },
  { type: 'wipeLeft', backward: 'wipeRight', name: 'Вытеснение по горизонтали' },
  { type: 'wipeUp', backward: 'wipeDown', name: 'Вытеснение по вертикали' },
];

export const SONG_TRANSITION_GROUPS = definitions.flatMap(definition => {
  const preset = TRANSITION_PRESETS.find(item => item.transition.type === definition.type);
  return preset ? [{ ...preset, name: definition.name, value: definition.type, backward: definition.backward }] : [];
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
