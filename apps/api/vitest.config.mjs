import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Bootstrapping a Nest testing module is slow on a cold module cache, especially when
    // turbo runs every workspace's tests in parallel.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
