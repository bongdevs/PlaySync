import { z } from 'zod';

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

const apiSchema = baseSchema.extend({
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
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_ROOT: z.string().min(1).default('./storage/uploads'),
  LOCAL_STORAGE_PUBLIC_BASE_URL: url.default('http://localhost:4000/uploads'),
  PAYMENT_PROVIDER: z.enum(['fake']).default('fake'),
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
  };
  storage: {
    driver: 'local' | 's3';
    localRoot: string;
    publicBaseUrl: string;
  };
  paymentProvider: 'fake';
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
    },
    storage: {
      driver: parsed.STORAGE_DRIVER,
      localRoot: parsed.LOCAL_STORAGE_ROOT,
      publicBaseUrl: parsed.LOCAL_STORAGE_PUBLIC_BASE_URL,
    },
    paymentProvider: parsed.PAYMENT_PROVIDER,
  });
}
