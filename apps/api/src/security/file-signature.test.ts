import { describe, expect, it } from 'vitest';
import { matchesDeclaredFileType } from './file-signature.js';

describe('matchesDeclaredFileType', () => {
  it.each([
    ['image/jpeg', Buffer.from([0xff, 0xd8, 0xff, 0xe0])],
    ['image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ['image/webp', Buffer.from('RIFF0000WEBP', 'ascii')],
    ['application/pdf', Buffer.from('%PDF-1.7', 'ascii')],
  ])('accepts a valid %s signature', (contentType, buffer) => {
    expect(matchesDeclaredFileType(buffer, contentType)).toBe(true);
  });

  it('rejects content that only claims to be an image', () => {
    expect(matchesDeclaredFileType(Buffer.from('<script>alert(1)</script>'), 'image/png')).toBe(
      false,
    );
  });
});
