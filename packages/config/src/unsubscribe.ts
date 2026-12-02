import { createHmac, timingSafeEqual } from 'node:crypto';

const PURPOSE = 'playsync:email-unsubscribe:v1';

function signature(userId: string, secret: string) {
  return createHmac('sha256', secret).update(`${PURPOSE}:${userId}`).digest('base64url');
}

/**
 * Creates a non-expiring, user-scoped email unsubscribe token. It only ever grants turning
 * email notifications off, so it is safe to embed in every email (RFC 8058 one-click).
 */
export function createUnsubscribeToken(userId: string, secret: string): string {
  return `${Buffer.from(userId, 'utf8').toString('base64url')}.${signature(userId, secret)}`;
}

/** Returns the user ID when the token is authentic, otherwise null. */
export function verifyUnsubscribeToken(token: string, secret: string): string | null {
  const [encodedUser, provided] = token.split('.');
  if (!encodedUser || !provided) return null;
  const userId = Buffer.from(encodedUser, 'base64url').toString('utf8');
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return null;
  const expected = Buffer.from(signature(userId, secret));
  const actual = Buffer.from(provided);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return userId;
}
