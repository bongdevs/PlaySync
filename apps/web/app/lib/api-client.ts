'use client';

export type ApiError = {
  code?: string;
  message?: string;
  errors?: Array<{ path: string; message: string }>;
};

let csrfToken: string | undefined;

export async function apiRequest<T>(
  apiUrl: string,
  path: string,
  init: RequestInit = {},
  retry = true,
): Promise<T> {
  const method = init.method?.toUpperCase() ?? 'GET';
  const headers = new Headers(init.headers);
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    if (!csrfToken) {
      const response = await fetch(`${apiUrl}/auth/csrf`, { credentials: 'include' });
      const body = (await response.json()) as { csrfToken: string };
      csrfToken = body.csrfToken;
    }
    headers.set('x-csrf-token', csrfToken);
    if (!(init.body instanceof FormData)) {
      headers.set('content-type', 'application/json');
    }
  }
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });
  const body = (await response.json().catch(() => ({}))) as T & ApiError;
  if (!response.ok) {
    if (response.status === 401 && retry && !['/auth/login', '/auth/refresh'].includes(path)) {
      await apiRequest(apiUrl, '/auth/refresh', { method: 'POST', body: '{}' }, false);
      return apiRequest<T>(apiUrl, path, init, false);
    }
    if (response.status === 403 && body.code === 'CSRF_TOKEN_INVALID') csrfToken = undefined;
    throw new Error(body.message ?? 'The request could not be completed.');
  }
  return body;
}
