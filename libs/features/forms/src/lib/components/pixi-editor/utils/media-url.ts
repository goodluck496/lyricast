/** Accept Windows paths as well as persistent asset and file URLs. */
export function normalizeMediaUrl(value: string): string {
  const source = value.trim().replace(/^"|"$/g, '');
  if (/^[a-z]:[\\/]/i.test(source)) {
    const url = new URL('file:///');
    url.pathname = '/' + source.replace(/\\/g, '/');
    return url.href;
  }
  if (source.startsWith('\\\\')) {
    return new URL(`file:${source.replace(/\\/g, '/')}`).href;
  }
  const url = new URL(source);
  if (!['https:', 'http:', 'file:', 'svc:', 'blob:'].includes(url.protocol)) {
    throw new Error('Укажите ссылку на медиа или путь к локальному файлу');
  }
  return url.href;
}
