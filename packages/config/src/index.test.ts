import { afterEach, describe, expect, it } from 'vitest';

import { getFrontendConfig } from './index.js';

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
});
