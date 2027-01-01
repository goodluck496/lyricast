/** Readable text for canvas/stage outputs, preserving authored line breaks. */
export function htmlToPlainText(html: string): string {
  const element = document.createElement('div');
  element.innerHTML = html
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n');
  element.querySelectorAll('script, style').forEach(node => node.remove());
  return (element.textContent ?? '').replace(/\u00a0/g, ' ').trim();
}
