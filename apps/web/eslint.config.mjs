import nextEslintPluginNext from '@next/eslint-plugin-next';
import nx from '@nx/eslint-plugin';
import importPlugin from 'eslint-plugin-import';
import baseConfig from '../../eslint.config.mjs';

const parentImports = {
  group: ['../*', '../**'],
  message: 'Use the @/ alias for files outside this folder (e.g. @/lib/repo, @/components/Icon).',
};
const baseUiImports = {
  group: ['@base-ui/react', '@base-ui/react/*'],
  message: 'Import UI parts from @/components/ui. Only src/components/ui may use @base-ui/react directly.',
};

export default [
  { plugins: { '@next/next': nextEslintPluginNext } },
  ...nx.configs['flat/react-typescript'],
  ...baseConfig,
  {
    ignores: ['.next/**/*', '**/out-tsc'],
  },
  {
    // Import rules: one way to reach every file, and the same order everywhere.
    //   @adp/*  workspace libraries
    //   @/*     anything in apps/web/src outside the current folder
    //   ./x     same folder only (siblings, a component's own CSS module)
    files: ['**/*.ts', '**/*.tsx'],
    plugins: { import: importPlugin },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [parentImports, baseUiImports],
        },
      ],
      'import/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', ['parent', 'sibling', 'index'], 'object', 'type'],
          pathGroups: [
            { pattern: '@adp/**', group: 'internal', position: 'before' },
            { pattern: '@/**', group: 'internal' },
          ],
          pathGroupsExcludedImportTypes: ['builtin'],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      'import/no-duplicates': 'error',
    },
  },
  {
    // The UI kit is the one place that wraps Base UI.
    files: ['src/components/ui/**/*.ts', 'src/components/ui/**/*.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [parentImports] }],
    },
  },
];
