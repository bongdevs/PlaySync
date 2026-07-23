import { describe, expect, it, vi } from 'vitest';

import { WorkerRuntime, type WorkerDependency } from './worker-runtime.js';

describe('worker runtime', () => {
  it('connects and gracefully disconnects dependencies once', async () => {
    const connect = vi.fn(() => Promise.resolve());
    const disconnect = vi.fn(() => Promise.resolve());
    const dependency: WorkerDependency = {
      connect,
      disconnect,
    };
    const runtime = new WorkerRuntime([dependency]);

    await runtime.start();
    await runtime.stop();
    await runtime.stop();

    expect(connect).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
