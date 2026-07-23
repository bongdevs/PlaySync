#!/usr/bin/env node

import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { join } from 'node:path';

import { getFrontendConfig, type FrontendKind } from './index.js';

const kinds = new Set<FrontendKind>(['web', 'scorer', 'overlay']);
const commands = new Set(['dev', 'build', 'start']);
const [kindArgument, commandArgument] = process.argv.slice(2);

if (!kindArgument || !kinds.has(kindArgument as FrontendKind)) {
  throw new Error('Expected an app kind: web, scorer, or overlay.');
}

if (!commandArgument || !commands.has(commandArgument)) {
  throw new Error('Expected a Next.js command: dev, build, or start.');
}

const kind = kindArgument as FrontendKind;
const config = getFrontendConfig(kind);
const requireFromApp = createRequire(join(process.cwd(), 'package.json'));
const nextCli = requireFromApp.resolve('next/dist/bin/next');
const forwardedArguments =
  commandArgument === 'build'
    ? [nextCli, commandArgument]
    : [nextCli, commandArgument, '--hostname', config.host, '--port', config.port.toString()];

const child = spawn(process.execPath, forwardedArguments, {
  cwd: process.cwd(),
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    child.kill(signal);
  });
}

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  process.exitCode = code ?? 1;
});
