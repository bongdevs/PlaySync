import { afterEach, describe, expect, it } from 'vitest';

import { getApiConfig, getFrontendConfig } from './index.js';

const originalEnvironment = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnvironment };
});

describe('validated frontend configuration', () => {
  it('uses the documented local defaults', () => {
    delete process.env.API_PUBLIC_URL;
    delete process.env.WEB_PUBLIC_URL;

    expect(getFrontendConfig('web')).toMatchObject({
      appUrl: 'http://localhost:3000',
      apiUrl: 'http://localhost:4000',
      port: 3000,
    });
  });

  it('rejects malformed public URLs', () => {
    process.env.API_PUBLIC_URL = 'not-a-url';

    expect(() => getFrontendConfig('web')).toThrow();
  });

  it('validates authentication secrets and configurable LAN origins', () => {
    process.env.AUTH_TOKEN_SECRET = 'a-secure-local-test-secret-with-at-least-32-characters';
    process.env.WEB_PUBLIC_URL = 'http://192.168.1.50:3000';
    process.env.ALLOWED_ORIGINS = 'http://localhost:3000,http://192.168.1.50:3000';

    expect(getApiConfig()).toMatchObject({
      webUrl: 'http://192.168.1.50:3000',
      allowedOrigins: ['http://localhost:3000', 'http://192.168.1.50:3000'],
      auth: { cookieSecure: false, accessTokenTtlSeconds: 900 },
    });
  });

  it('rejects a weak authentication token secret', () => {
    process.env.AUTH_TOKEN_SECRET = 'too-short';

    expect(() => getApiConfig()).toThrow();
  });
});
