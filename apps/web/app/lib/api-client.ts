'use client';

export type ApiError = {
  code?: string;
  message?: string;
  errors?: Array<{ path: string; message: string }>;
};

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

async function fetchFromApi(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Error(
      'Unable to reach the PlaySync API. Make sure the local services are running, then try again.',
    );
  }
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
      const response = await fetchFromApi(`${apiUrl}/auth/csrf`, { credentials: 'include' });
      const body = (await response.json().catch(() => ({}))) as ApiError & {
        csrfToken?: string;
      };
      if (!response.ok || !body.csrfToken) {
        throw new Error(body.message ?? 'Unable to initialize a secure request. Please try again.');
      }
      csrfToken = body.csrfToken;
    }
    headers.set('x-csrf-token', csrfToken);
    if (!(init.body instanceof FormData)) {
      headers.set('content-type', 'application/json');
    }
  }
  const response = await fetchFromApi(`${apiUrl}${path}`, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });
  const body = (await response.json().catch(() => ({}))) as T & ApiError;
  if (!response.ok) {
    if (response.status === 401 && retry && !['/auth/login', '/auth/refresh'].includes(path)) {
      await refreshSession(apiUrl);
      return apiRequest<T>(apiUrl, path, init, false);
    }
    if (response.status === 403 && body.code === 'CSRF_TOKEN_INVALID') {
      // Another PlaySync tab (the scorer, a second dashboard) fetched a new token and replaced
      // the shared cookie. Fetch a fresh token and send the request once more.
      csrfToken = undefined;
      if (!csrfRetried) return apiRequest<T>(apiUrl, path, init, retry, true);
    }
    throw new Error(body.message ?? 'The request could not be completed.');
  }
  return body;
}
