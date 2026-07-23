import { spawnSync } from 'node:child_process';
import process from 'node:process';

import { loadRootEnvironment } from './load-root-env.mjs';

loadRootEnvironment();

const args = process.argv.slice(2);
const result = spawnSync('pnpm', ['exec', 'prisma', ...args], {
  cwd: process.cwd(),
  env: process.env,
  shell: process.platform === 'win32',
  stdio: 'inherit',
});

if (result.status !== 0) {
  throw new Error(`Prisma command failed with status ${String(result.status)}.`);
}
