const path = require('node:path');

const shared = {
  preset: 'jest-expo',
  rootDir: __dirname,
  setupFilesAfterEnv: [],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'mjs'],
  modulePathIgnorePatterns: ['<rootDir>/.artifacts/'],
};

module.exports = {
  coverageDirectory: path.join(__dirname, 'coverage'),
  coverageReporters: ['text', 'json-summary', 'lcov', 'json'],
  projects: [
    {
      ...shared,
      displayName: 'core',
      testEnvironment: 'node',
      testMatch: [
        '<rootDir>/src/core/foundation/**/*.test.ts',
        '<rootDir>/src/core/settings/**/*.test.ts',
        '<rootDir>/src/core/youtube/**/*.test.ts',
        '<rootDir>/src/core/captions/**/*.test.ts',
        '<rootDir>/src/core/translate/**/*.test.ts',
        '<rootDir>/test/unit/**/*.test.ts',
        '<rootDir>/test/architecture/**/*.test.ts',
      ],
      collectCoverageFrom: [
        'src/core/foundation/**/*.ts',
        'src/core/settings/**/*.ts',
        'src/core/translate/translation.ts',
        'src/core/translate/constants.ts',
        'src/core/translate/errors.ts',
        'src/core/translate/routing.ts',
        'src/core/translate/engineDragLayout.ts',
        'src/core/translate/openaiEndpoints.ts',
        'src/core/translate/systemLanguage.ts',
        'src/core/translate/apiKeys.ts',
        'src/core/translate/providerGate.ts',
        'src/core/translate/health.ts',
        'src/core/translate/hash.ts',
        'src/core/translate/engines/**/*.ts',
        'src/core/translate/session/**/*.ts',
        'src/core/translate/cache/**/*.ts',
        '!src/core/translate/engines/index.ts',
        '!src/core/translate/session/index.ts',
        '!src/core/translate/cache/index.ts',
        '!src/core/translate/__tests__/helpers.ts',
        '!src/core/foundation/index.ts',
        '!src/core/settings/index.ts',
        '!src/core/**/*.test.ts',
      ],
    },
    {
      ...shared,
      displayName: 'components',
      testMatch: ['<rootDir>/test/component/**/*.test.tsx'],
    },
  ],
};
