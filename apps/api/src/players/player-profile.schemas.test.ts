import { describe, expect, it } from 'vitest';
import { updateProfileSchema } from './player-profile.schemas.js';

describe('player contact details', () => {
  it('keeps phone numbers and turns empty fields into null', () => {
    expect(
      updateProfileSchema.parse({
        contactPhone: ' +880 1712-345678 ',
        contactWhatsapp: '',
        contactEmail: '',
      }),
    ).toEqual({ contactPhone: '+880 1712-345678', contactWhatsapp: null, contactEmail: null });
  });

  it('turns a Facebook username or bare link into a full link', () => {
    const facebook = (value: string) =>
      updateProfileSchema.parse({ facebookUrl: value }).facebookUrl;
    expect(facebook('rakib.hasan')).toBe('https://facebook.com/rakib.hasan');
    expect(facebook('fb.com/rakib')).toBe('https://fb.com/rakib');
    expect(facebook('https://www.facebook.com/rakib')).toBe('https://www.facebook.com/rakib');
  });

  it('refuses links and numbers that are not contact details', () => {
    expect(updateProfileSchema.safeParse({ facebookUrl: 'https://evil.example/x' }).success).toBe(
      false,
    );
    expect(updateProfileSchema.safeParse({ contactPhone: 'call me' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ contactEmail: 'not-an-email' }).success).toBe(false);
  });
});
