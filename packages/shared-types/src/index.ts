export type DependencyStatus = Readonly<{
  status: 'up' | 'down';
  latencyMs: number;
  message?: string;
}>;

export type HealthResponse = Readonly<{
  service: 'playsync-api';
  status: 'ok' | 'degraded';
  timestamp: string;
  dependencies: Readonly<{
    database: DependencyStatus;
    valkey: DependencyStatus;
  }>;
}>;
