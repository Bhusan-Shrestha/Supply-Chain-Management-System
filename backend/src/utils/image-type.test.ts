import { describe, it, expect } from 'vitest';
import { matchesImageType } from './image-type.js';

const bytes = (s: string) => Buffer.from(s, 'latin1');

describe('matchesImageType', () => {
  it('accepts real signatures and refuses a disguised file', () => {
    expect(matchesImageType(bytes('\xff\xd8\xff\xe0'), 'image/jpeg')).toBe(true);
    expect(matchesImageType(bytes('\x89PNG\r\n\x1a\n'), 'image/png')).toBe(true);
    expect(matchesImageType(bytes('RIFF....WEBP'), 'image/webp')).toBe(true);
    expect(matchesImageType(bytes('GIF89a'), 'image/gif')).toBe(true);
    expect(matchesImageType(bytes('<script>alert(1)</script>'), 'image/png')).toBe(false);
    expect(matchesImageType(bytes('\x89PNG\r\n\x1a\n'), 'image/jpeg')).toBe(false);
  });
});
