import eslint from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const boundaryRules = {
  '@typescript-eslint/consistent-type-imports': 'error',
  '@typescript-eslint/no-explicit-any': 'error',
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['@playsync/ui/*', '@playsync/database/*', '@nestjs/*', 'next/*', 'react/*'],
          message:
            'Domain and sport packages must not depend on UI, framework, or infrastructure packages.',
        },
      ],
    },
  ],
};

export default [
  eslint.configs.recommended,
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    files: ['**/public/sw.js'],
    languageOptions: {
      globals: globals.serviceworker,
    },
  },
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({
    ...config,
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      ...config.languageOptions,
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: process.cwd(),
      },
    },
  })),
  {
    files: [
      'apps/web/**/*.ts',
      'apps/web/**/*.tsx',
      'apps/scorer/**/*.ts',
      'apps/scorer/**/*.tsx',
      'apps/overlay/**/*.ts',
      'apps/overlay/**/*.tsx',
    ],
    plugins: {
      '@next/next': nextPlugin,
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },
  {
    files: [
      'packages/sports-core/**/*.ts',
      'packages/cricket-engine/**/*.ts',
      'packages/football-engine/**/*.ts',
      'packages/billing-engine/**/*.ts',
    ],
    rules: boundaryRules,
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },
];
