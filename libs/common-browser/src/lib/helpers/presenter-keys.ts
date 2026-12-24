export type PresenterCommand = 'prev' | 'next' | 'start' | 'pause' | 'blackout';

export function presenterCommand(event: KeyboardEvent): PresenterCommand | null {
  if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return null;
  const target = event.target;
  if (target instanceof HTMLElement) {
    if (target.isContentEditable || target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"],[role="slider"],[role="combobox"]')) return null;
    if (['Tab', 'Enter'].includes(event.key) && target.closest('button,a,[role="button"],[role="tab"]')) return null;
  }
  if (event.code === 'KeyB' || event.key.toLowerCase() === 'b') return 'blackout';
  switch (event.key) {
    case 'PageUp': case 'ArrowUp': case 'ArrowLeft': return 'prev';
    case 'PageDown': case 'ArrowDown': case 'ArrowRight': case 'Tab': return 'next';
    case 'Enter': return 'start';
    case 'Escape': return 'pause';
    default: return null;
  }
}
