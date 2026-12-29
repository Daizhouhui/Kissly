import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import baseline from './config/quality/legacy-baseline.json' with { type: 'json' };

export default tseslint.config(
  { ignores: ['node_modules/**', ...baseline.eslintIgnores] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
    },
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-empty': ['error', { allowEmptyCatch: false }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['jest.config.js', 'babel.config.js', 'test/setup/async-storage.js'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // React Native loads bundled image assets through require().
    files: ['src/app/nav/TabsLayout.tsx', 'src/app/screens/settings/AboutSettingsScreen.tsx'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['scripts/quality/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
  {
    files: [
      'app/**/*.{ts,tsx}',
      'src/ui/**/*.{ts,tsx}',
      'src/app/**/*.{ts,tsx}',
      'src/player/**/*.{ts,tsx}',
      'src/core/**/*.{ts,tsx}',
    ],
    ignores: ['**/i18n*.ts', '**/*dictionary*.ts', '**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/[\\u4e00-\\u9fff]/]',
          message: 'Wrap CJK UI literals with i18n t() instead of hard-coding them.',
        },
      ],
    },
  },
  prettier,
);
