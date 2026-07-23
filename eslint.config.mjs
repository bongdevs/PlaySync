import playsyncConfig from './packages/eslint-config/base.mjs';

export default [
  {
    ignores: [
      '**/.next/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/dist/**',
      '**/*.d.ts',
      '**/node_modules/**',
      '**/generated/**',
    ],
  },
  ...playsyncConfig,
];
