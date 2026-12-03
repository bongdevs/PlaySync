'use client';

export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

let csrfToken: string | undefined;
// Shared so parallel requests that all receive 401 rotate the session once instead of each
// firing its own refresh (which trips the refresh rate limit and revokes the rotated token).
let refreshInFlight: Promise<unknown> | undefined;

function refreshSession(apiUrl: string): Promise<unknown> {
  refreshInFlight ??= apiRequest(
    apiUrl,
    '/auth/refresh',
    { method: 'POST', body: '{}' },
    false,
  ).finally(() => {
    refreshInFlight = undefined;
  });
  return refreshInFlight;
}

export async function apiRequest<T>(
  apiUrl: string,
  path: string,
  init: RequestInit = {},
  retry = true,
  csrfRetried = false,
): Promise<T> {
  const method = init.method?.toUpperCase() ?? 'GET';
  const headers = new Headers(init.headers);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    if (!csrfToken) {
      try {
        const response = await fetch(`${apiUrl}/auth/csrf`, { credentials: 'include' });
        const body = (await response.json()) as { csrfToken?: string };
        if (!response.ok || !body.csrfToken) {
          throw new ApiRequestError('Could not establish a secure session.', response.status);
        }
        csrfToken = body.csrfToken;
      } catch (error) {
        if (error instanceof ApiRequestError) throw error;
        throw new ApiRequestError('The server is unavailable.', 0);
      }
    }
    headers.set('x-csrf-token', csrfToken);
    if (!(init.body instanceof FormData)) headers.set('content-type', 'application/json');
  }
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    throw new ApiRequestError('The server is unavailable.', 0);
  }
  const body = (await response.json().catch(() => ({}))) as T & {
    code?: string;
    message?: string;
  };
  if (!response.ok) {
    if (response.status === 401 && retry && !['/auth/login', '/auth/refresh'].includes(path)) {
      await refreshSession(apiUrl);
      return apiRequest<T>(apiUrl, path, init, false);
    }
    if (response.status === 403 && body.code === 'CSRF_TOKEN_INVALID') {
      // Another PlaySync tab (the dashboard, a second scorer) fetched a new token and replaced
      // the shared cookie. Fetch a fresh token and send the request once more.
      csrfToken = undefined;
      if (!csrfRetried) return apiRequest<T>(apiUrl, path, init, retry, true);
    }
    throw new ApiRequestError(body.message || 'Request failed.', response.status, body.code);
  }
  return body;
}
