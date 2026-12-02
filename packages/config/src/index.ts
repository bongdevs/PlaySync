import { z } from 'zod';
import { isAbsolute, resolve } from 'node:path';

const url = z.url();
const port = z.coerce.number().int().min(1).max(65_535);
const originList = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(z.array(url).min(1));

function emptyToUndefined(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}
const optionalText = z.preprocess(emptyToUndefined, z.string().min(1).optional());

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  WEB_PORT: port.default(3000),
  SCORER_PORT: port.default(3001),
  OVERLAY_PORT: port.default(3002),
  API_PORT: port.default(4000),
  WEB_PUBLIC_URL: url.default('http://localhost:3000'),
  SCORER_PUBLIC_URL: url.default('http://localhost:3001'),
  OVERLAY_PUBLIC_URL: url.default('http://localhost:3002'),
  API_PUBLIC_URL: url.default('http://localhost:4000'),
  ALLOWED_ORIGINS: originList.default([
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:3002',
  ]),
  SOCKET_ALLOWED_ORIGINS: originList.default([
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:3002',
  ]),
});

const apiSchema = baseSchema
  .extend({
    WORKSPACE_ROOT: z.string().min(1).default('../..'),
    DATABASE_URL: z
      .url()
      .default(
        'postgresql://playsync:playsync_local_password@localhost:5432/playsync?schema=public&connect_timeout=3&pool_timeout=3',
      ),
    VALKEY_URL: z.url().default('redis://localhost:6379'),
    SMTP_HOST: z.string().min(1).default('localhost'),
    SMTP_PORT: port.default(1025),
    SMTP_SECURE: z.stringbool().default(false),
    SMTP_FROM: z.string().min(3).default('PlaySync Local <noreply@playsync.local>'),
    SMTP_USER: optionalText,
    SMTP_PASSWORD: optionalText,
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    LOCAL_STORAGE_ROOT: z.string().min(1).default('./storage/uploads'),
    LOCAL_STORAGE_PUBLIC_BASE_URL: url.default('http://localhost:4000/uploads'),
    S3_BUCKET: optionalText,
    S3_REGION: z.string().min(1).default('auto'),
    S3_ENDPOINT: z.preprocess(emptyToUndefined, url.optional()),
    S3_ACCESS_KEY_ID: optionalText,
    S3_SECRET_ACCESS_KEY: optionalText,
    S3_FORCE_PATH_STYLE: z.stringbool().default(false),
    S3_KEY_PREFIX: z.string().default(''),
    ERROR_REPORT_WEBHOOK_URL: z.preprocess(emptyToUndefined, url.optional()),
    RELEASE: z.string().default('dev'),
    ALLOW_FAKE_PAYMENTS: z.stringbool().default(false),
    PAYMENT_PROVIDER: z.enum(['fake']).default('fake'),
    AUTH_TOKEN_SECRET: z.string().min(32),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(120).default(30),
    INVITATION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    COOKIE_SECURE: z.stringbool().default(false),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    MAX_UPLOAD_BYTES: z.coerce.number().int().min(1024).max(25_000_000).default(10_000_000),
    THROTTLE_TTL_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().min(1).max(100_000).default(120),
  })
  .superRefine((env, context) => {
    const issue = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    if (env.STORAGE_DRIVER === 's3') {
      if (!env.S3_BUCKET) issue('S3_BUCKET', 'S3_BUCKET is required when STORAGE_DRIVER=s3.');
      if (Boolean(env.S3_ACCESS_KEY_ID) !== Boolean(env.S3_SECRET_ACCESS_KEY)) {
        issue(
          'S3_SECRET_ACCESS_KEY',
          'Set both S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, or neither.',
        );
      }
    }
    if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) {
      issue('SMTP_PASSWORD', 'Set both SMTP_USER and SMTP_PASSWORD, or neither.');
    }
    if (env.NODE_ENV === 'production') {
      if (!env.COOKIE_SECURE) issue('COOKIE_SECURE', 'COOKIE_SECURE must be true in production.');
      if (
        env.AUTH_TOKEN_SECRET.length < 48 ||
        /local|change|example/i.test(env.AUTH_TOKEN_SECRET)
      ) {
        issue(
          'AUTH_TOKEN_SECRET',
          'Use a generated secret of at least 48 characters in production.',
        );
      }
      if (env.PAYMENT_PROVIDER === 'fake' && !env.ALLOW_FAKE_PAYMENTS) {
        issue(
          'PAYMENT_PROVIDER',
          'The fake payment provider is refused in production unless ALLOW_FAKE_PAYMENTS=true.',
        );
      }
    }
  });

export type FrontendKind = 'web' | 'scorer' | 'overlay';

export type FrontendConfig = Readonly<{
  appName: string;
  appKind: FrontendKind;
  appUrl: string;
  apiUrl: string;
  host: string;
  port: number;
}>;

export type S3StorageConfig = {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle: boolean;
  keyPrefix: string;
};

export type StorageConfig = {
  driver: 'local' | 's3';
  localRoot: string;
  publicBaseUrl: string;
  s3?: S3StorageConfig;
};

export type ApiConfig = Readonly<{
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number;
  apiUrl: string;
  allowedOrigins: string[];
  socketAllowedOrigins: string[];
  databaseUrl: string;
  valkeyUrl: string;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    from: string;
    auth?: { user: string; pass: string };
  };
  storage: StorageConfig;
  monitoring: {
    errorReportWebhookUrl?: string;
    release: string;
  };
  paymentProvider: 'fake';
  webUrl: string;
  overlayUrl: string;
  auth: {
    tokenSecret: string;
    accessTokenTtlSeconds: number;
    refreshTokenTtlDays: number;
    emailVerificationTtlHours: number;
    passwordResetTtlMinutes: number;
    invitationTtlDays: number;
    cookieSecure: boolean;
    cookieSameSite: 'lax' | 'strict' | 'none';
    maxUploadBytes: number;
  };
  throttle: {
    ttlMs: number;
    limit: number;
  };
}>;

function environment(): NodeJS.ProcessEnv {
  return process.env;
}

export function getFrontendConfig(kind: FrontendKind): FrontendConfig {
  const parsed = baseSchema.parse(environment());
  const app = {
    web: { name: 'PlaySync Web', url: parsed.WEB_PUBLIC_URL, port: parsed.WEB_PORT },
    scorer: {
      name: 'PlaySync Scorer',
      url: parsed.SCORER_PUBLIC_URL,
      port: parsed.SCORER_PORT,
    },
    overlay: {
      name: 'PlaySync Overlay',
      url: parsed.OVERLAY_PUBLIC_URL,
      port: parsed.OVERLAY_PORT,
    },
  }[kind];

  return Object.freeze({
    appName: app.name,
    appKind: kind,
    appUrl: app.url,
    apiUrl: parsed.API_PUBLIC_URL,
    host: parsed.HOST,
    port: app.port,
  });
}

export function getApiConfig(): ApiConfig {
  const parsed = apiSchema.parse(environment());
  const storageRoot = isAbsolute(parsed.LOCAL_STORAGE_ROOT)
    ? parsed.LOCAL_STORAGE_ROOT
    : resolve(parsed.WORKSPACE_ROOT, parsed.LOCAL_STORAGE_ROOT);
  return Object.freeze({
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.API_PORT,
    apiUrl: parsed.API_PUBLIC_URL,
    allowedOrigins: parsed.ALLOWED_ORIGINS,
    socketAllowedOrigins: parsed.SOCKET_ALLOWED_ORIGINS,
    databaseUrl: parsed.DATABASE_URL,
    valkeyUrl: parsed.VALKEY_URL,
    smtp: {
      host: parsed.SMTP_HOST,
      port: parsed.SMTP_PORT,
      secure: parsed.SMTP_SECURE,
      from: parsed.SMTP_FROM,
      ...(parsed.SMTP_USER && parsed.SMTP_PASSWORD
        ? { auth: { user: parsed.SMTP_USER, pass: parsed.SMTP_PASSWORD } }
        : {}),
    },
    storage: {
      driver: parsed.STORAGE_DRIVER,
      localRoot: storageRoot,
      publicBaseUrl: parsed.LOCAL_STORAGE_PUBLIC_BASE_URL,
      ...(parsed.STORAGE_DRIVER === 's3' && parsed.S3_BUCKET
        ? {
            s3: {
              bucket: parsed.S3_BUCKET,
              region: parsed.S3_REGION,
              forcePathStyle: parsed.S3_FORCE_PATH_STYLE,
              keyPrefix: parsed.S3_KEY_PREFIX,
              ...(parsed.S3_ENDPOINT ? { endpoint: parsed.S3_ENDPOINT } : {}),
              ...(parsed.S3_ACCESS_KEY_ID && parsed.S3_SECRET_ACCESS_KEY
                ? {
                    accessKeyId: parsed.S3_ACCESS_KEY_ID,
                    secretAccessKey: parsed.S3_SECRET_ACCESS_KEY,
                  }
                : {}),
            },
          }
        : {}),
    },
    monitoring: {
      release: parsed.RELEASE,
      ...(parsed.ERROR_REPORT_WEBHOOK_URL
        ? { errorReportWebhookUrl: parsed.ERROR_REPORT_WEBHOOK_URL }
        : {}),
    },
    paymentProvider: parsed.PAYMENT_PROVIDER,
    webUrl: parsed.WEB_PUBLIC_URL,
    overlayUrl: parsed.OVERLAY_PUBLIC_URL,
    auth: {
      tokenSecret: parsed.AUTH_TOKEN_SECRET,
      accessTokenTtlSeconds: parsed.ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenTtlDays: parsed.REFRESH_TOKEN_TTL_DAYS,
      emailVerificationTtlHours: parsed.EMAIL_VERIFICATION_TTL_HOURS,
      passwordResetTtlMinutes: parsed.PASSWORD_RESET_TTL_MINUTES,
      invitationTtlDays: parsed.INVITATION_TTL_DAYS,
      cookieSecure: parsed.COOKIE_SECURE,
      cookieSameSite: parsed.COOKIE_SAME_SITE,
      maxUploadBytes: parsed.MAX_UPLOAD_BYTES,
    },
    throttle: {
      ttlMs: parsed.THROTTLE_TTL_MS,
      limit: parsed.THROTTLE_LIMIT,
    },
  });
}
