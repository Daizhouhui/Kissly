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
        '<rootDir>/src/core/learning/**/*.test.ts',
        '<rootDir>/src/core/sync/**/*.test.ts',
        '<rootDir>/src/core/library/**/*.test.ts',
        '<rootDir>/test/unit/**/*.test.ts',
        '<rootDir>/test/architecture/**/*.test.ts',
      ],
      collectCoverageFrom: [
        'src/core/foundation/**/*.ts',
        'src/core/settings/**/*.ts',
        'src/core/learning/**/*.ts',
        'src/core/sync/**/*.ts',
        'src/core/library/**/*.ts',
        '!src/core/foundation/index.ts',
        '!src/core/settings/index.ts',
        '!src/core/learning/index.ts',
        '!src/core/sync/index.ts',
        '!src/core/library/index.ts',
        '!src/core/sync/webdav.ts',
        '!src/core/sync/collection.ts',
        '!src/core/sync/favorites.ts',
        '!src/core/sync/progress.ts',
        '!src/core/sync/sentences.ts',
        '!src/core/sync/subscriptions.ts',
        '!src/core/sync/vocabulary.ts',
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
