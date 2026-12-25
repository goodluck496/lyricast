import { normalizeMediaUrl } from './media-url';

describe('normalizeMediaUrl', () => {
  it('preserves spaces, Cyrillic and reserved characters in Windows filenames', () => {
    const result = new URL(normalizeMediaUrl('"C:\\Медиа\\фон #1?.mp4"'));
    expect(result.protocol).toBe('file:');
    expect(decodeURIComponent(result.pathname)).toBe('/C:/Медиа/фон #1?.mp4');
    expect(result.hash).toBe('');
    expect(result.search).toBe('');
  });
  it('accepts persistent asset URLs and rejects executable URLs', () => {
    expect(normalizeMediaUrl('svc://asset/files/video-id')).toBe('svc://asset/files/video-id');
    expect(() => normalizeMediaUrl('javascript:alert(1)')).toThrow();
  });
});
