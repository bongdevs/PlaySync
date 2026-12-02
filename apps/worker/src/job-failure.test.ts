import { afterEach, describe, expect, it, vi } from 'vitest';

import { recordJobFailure, setWorkerErrorReporter } from './job-failure.js';

afterEach(() => setWorkerErrorReporter(undefined));

describe('background job failures', () => {
  it('logs, stores and reports the failure without throwing', async () => {
    const create = vi.fn().mockRejectedValue(new Error('database unavailable'));
    const report = vi.fn();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setWorkerErrorReporter(report);

    await expect(
      recordJobFailure(
        { backgroundJobFailure: { create } } as never,
        'organization-retention',
        new Error('retention failed'),
      ),
    ).resolves.toBeUndefined();

    expect(log).toHaveBeenCalledWith(expect.stringContaining('organization_retention_failed'));
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        jobType: 'organization-retention',
        errorMessage: 'retention failed',
      }) as unknown,
    });
    expect(report).toHaveBeenCalledWith(expect.any(Error), { job: 'organization-retention' });
    log.mockRestore();
  });
});
