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

describe('deployment configuration', () => {
  const secret = 'a-secure-local-test-secret-with-at-least-32-characters';

  it('maps S3-compatible storage and authenticated SMTP', () => {
    process.env.AUTH_TOKEN_SECRET = secret;
    process.env.STORAGE_DRIVER = 's3';
    process.env.S3_BUCKET = 'playsync-uploads';
    process.env.S3_ENDPOINT = 'https://storage.example.test';
    process.env.S3_ACCESS_KEY_ID = 'key';
    process.env.S3_SECRET_ACCESS_KEY = 'secret';
    process.env.S3_FORCE_PATH_STYLE = 'true';
    process.env.SMTP_USER = 'mailer';
    process.env.SMTP_PASSWORD = 'mail-password';

    expect(getApiConfig()).toMatchObject({
      smtp: { auth: { user: 'mailer', pass: 'mail-password' } },
      storage: {
        driver: 's3',
        s3: {
          bucket: 'playsync-uploads',
          endpoint: 'https://storage.example.test',
          forcePathStyle: true,
          accessKeyId: 'key',
        },
      },
    });
  });

  it('requires a bucket for S3 storage and paired credentials', () => {
    process.env.AUTH_TOKEN_SECRET = secret;
    process.env.STORAGE_DRIVER = 's3';
    delete process.env.S3_BUCKET;
    expect(() => getApiConfig()).toThrow(/S3_BUCKET/);

    process.env.STORAGE_DRIVER = 'local';
    process.env.SMTP_USER = 'mailer';
    delete process.env.SMTP_PASSWORD;
    expect(() => getApiConfig()).toThrow(/SMTP_PASSWORD/);
  });

  it('refuses unsafe production settings', () => {
    process.env.NODE_ENV = 'production';
    process.env.AUTH_TOKEN_SECRET = 'playsync-local-development-secret-change-before-shared-use';
    process.env.COOKIE_SECURE = 'false';
    process.env.PAYMENT_PROVIDER = 'fake';
    delete process.env.ALLOW_FAKE_PAYMENTS;

    const failure = (() => {
      try {
        getApiConfig();
        return '';
      } catch (error) {
        return String(error);
      }
    })();
    expect(failure).toContain('COOKIE_SECURE');
    expect(failure).toContain('AUTH_TOKEN_SECRET');
    expect(failure).toContain('PAYMENT_PROVIDER');

    process.env.AUTH_TOKEN_SECRET = 'q8V3nT1xR6mW0pL4zK9sD2fH7jB5cY1aE3gU8iO6tN4rM2vX';
    process.env.COOKIE_SECURE = 'true';
    process.env.ALLOW_FAKE_PAYMENTS = 'true';
    expect(getApiConfig().nodeEnv).toBe('production');
  });
});
