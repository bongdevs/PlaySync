import { describe, expect, it, vi } from 'vitest';

import { buildErrorReport, createErrorReporter } from './monitoring.js';

const identity = { service: 'playsync-api', release: '1.2.3', environment: 'production' };

describe('error reports', () => {
  it('summarizes the error and redacts secrets', () => {
    const report = buildErrorReport(
      new Error('connect failed password=hunter2 token: abc123'),
      { method: 'POST', route: '/auth/login', status: 500, skipped: undefined },
      identity,
      new Date('2026-12-03T00:00:00Z'),
    );

    expect(report.message).toBe('connect failed password=[redacted] token: [redacted]');
    expect(report.stack).not.toContain('hunter2');
    expect(report.context).toEqual({ method: 'POST', route: '/auth/login', status: 500 });
    expect(report.text).toContain('[production] playsync-api@1.2.3: Error:');
    expect(report.text).toContain('(POST /auth/login)');
    expect(report.content).toBe(report.text);
  });

  it('logs every report and rate-limits webhook posts', () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const lines: string[] = [];
    const reporter = createErrorReporter({
      ...identity,
      webhookUrl: 'https://alerts.example.test/hook',
      maxPerMinute: 2,
      fetchImpl,
      log: (line) => lines.push(line),
      now: () => new Date('2026-12-03T00:00:00Z'),
    });

    reporter(new Error('one'));
    reporter(new Error('two'));
    reporter('three');

    expect(lines).toHaveLength(3);
    expect(JSON.parse(lines[2] ?? '{}')).toMatchObject({ event: 'error_report', name: 'NonError' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://alerts.example.test/hook');
    expect(JSON.parse(init.body as string)).toMatchObject({ message: 'one', release: '1.2.3' });
  });

  it('only logs when no webhook is configured and never throws', () => {
    const fetchImpl = vi.fn();
    const reporter = createErrorReporter({
      ...identity,
      fetchImpl,
      log: () => {
        throw new Error('stderr closed');
      },
    });

    expect(() => reporter(new Error('quiet'))).not.toThrow();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
