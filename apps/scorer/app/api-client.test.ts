import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from './api-client';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('scorer api client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches a new CSRF token and retries once when another tab replaced it', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ csrfToken: 'old-token' }))
      .mockResolvedValueOnce(
        json({ code: 'CSRF_TOKEN_INVALID', message: 'Refresh the page and try again.' }, 403),
      )
      .mockResolvedValueOnce(json({ csrfToken: 'new-token' }))
      .mockResolvedValueOnce(json({ sequence: 12 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiRequest('http://api.test', '/events', { method: 'POST', body: '{}' }),
    ).resolves.toEqual({ sequence: 12 });

    const headers = fetchMock.mock.calls[3]?.[1] as RequestInit;
    expect(new Headers(headers.headers).get('x-csrf-token')).toBe('new-token');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('recovers when the session expired and the CSRF token was replaced at the same time', async () => {
    const csrfInvalid = () =>
      json({ code: 'CSRF_TOKEN_INVALID', message: 'Refresh the page and try again.' }, 403);
    const fetchMock = vi
      .fn()
      // The module keeps the token from the previous test, so the first call is the command.
      .mockResolvedValueOnce(json({ code: 'UNAUTHENTICATED' }, 401))
      .mockResolvedValueOnce(csrfInvalid()) // /auth/refresh with the stale token
      .mockResolvedValueOnce(json({ csrfToken: 'fresh-token' }))
      .mockResolvedValueOnce(json({ refreshed: true })) // /auth/refresh again
      .mockResolvedValueOnce(json({ sequence: 15 })); // the command, retried
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      apiRequest('http://api.test', '/events', { method: 'POST', body: '{}' }),
    ).resolves.toEqual({ sequence: 15 });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      'http://api.test/events',
      'http://api.test/auth/refresh',
      'http://api.test/auth/csrf',
      'http://api.test/auth/refresh',
      'http://api.test/events',
    ]);
  });
});
