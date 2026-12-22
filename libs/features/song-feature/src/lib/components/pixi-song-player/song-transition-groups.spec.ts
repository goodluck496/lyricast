import { SlideTransition } from '@lyri-cast/entities';
import { SONG_TRANSITION_GROUPS, resolveSongTransition, songTransitionGroup, songTransitionInverted } from './song-transition-groups';

describe('Grouped song transitions', () => {
  it.each(SONG_TRANSITION_GROUPS)('reverses $name and inversion swaps both directions', group => {
    const configured = { ...group.transition, duration: 450, delay: 20 };
    expect(resolveSongTransition(configured, false, 'next').type).toBe(group.value);
    expect(resolveSongTransition(configured, false, 'prev').type).toBe(group.backward);
    expect(resolveSongTransition(configured, true, 'next').type).toBe(group.backward);
    expect(resolveSongTransition(configured, true, 'prev').type).toBe(group.value);
    expect(resolveSongTransition(configured, true, 'prev').duration).toBe(450);
    expect(resolveSongTransition(configured, true, 'prev').delay).toBe(20);
  });
  it('keeps a saved rightward preset working without losing its direction', () => {
    const old: SlideTransition = { type: 'slideRight', duration: 600, easing: 'easeInOut' };
    expect(songTransitionGroup(old.type)?.value).toBe('slideLeft');
    expect(songTransitionInverted(old.type, undefined)).toBe(true);
    expect(resolveSongTransition(old, undefined, 'next').type).toBe('slideRight');
    expect(resolveSongTransition(old, undefined, 'prev').type).toBe('slideLeft');
  });
});
