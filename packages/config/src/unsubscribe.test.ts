import { describe, expect, it } from 'vitest';
import { createUnsubscribeToken, verifyUnsubscribeToken } from './unsubscribe.js';

const secret = 'unsubscribe-test-secret-at-least-32-characters';
const userId = '3f1c2a5e-8b7d-4c1a-9e2f-0a1b2c3d4e5f';

describe('unsubscribe tokens', () => {
  it('round-trips a user ID', () => {
    expect(verifyUnsubscribeToken(createUnsubscribeToken(userId, secret), secret)).toBe(userId);
  });

  it('rejects tokens signed with another secret', () => {
    const token = createUnsubscribeToken(userId, `${secret}-other`);
    expect(verifyUnsubscribeToken(token, secret)).toBeNull();
  });

  it('rejects a signature moved onto another user', () => {
    const [, sig] = createUnsubscribeToken(userId, secret).split('.');
    const other = Buffer.from('00000000-0000-4000-8000-000000000000').toString('base64url');
    expect(verifyUnsubscribeToken(`${other}.${sig}`, secret)).toBeNull();
  });

  it('rejects malformed tokens', () => {
    expect(verifyUnsubscribeToken('', secret)).toBeNull();
    expect(verifyUnsubscribeToken('abc', secret)).toBeNull();
    expect(verifyUnsubscribeToken('abc.def', secret)).toBeNull();
  });
});
