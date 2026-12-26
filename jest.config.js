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
        '<rootDir>/src/core/learning/**/*.test.ts',
        '<rootDir>/test/unit/**/*.test.ts',
        '<rootDir>/test/architecture/**/*.test.ts',
      ],
      collectCoverageFrom: [
        'src/core/foundation/**/*.ts',
        'src/core/settings/**/*.ts',
        'src/core/youtube/types.ts',
        'src/core/youtube/guards.ts',
        'src/core/youtube/html.ts',
        'src/core/youtube/budget.ts',
        'src/core/youtube/client.ts',
        'src/core/youtube/captionProvider.ts',
        'src/core/youtube/sources.ts',
        'src/core/youtube/rssParse.ts',
        'src/core/youtube/parsers/**/*.ts',
        'src/core/captions/**/*.ts',
        'src/core/learning/**/*.ts',
        '!src/core/youtube/index.ts',
        '!src/core/youtube/parsers/index.ts',
        '!src/core/captions/index.ts',
        '!src/core/captions/types.ts',
        '!src/core/foundation/index.ts',
        '!src/core/settings/index.ts',
        '!src/core/learning/index.ts',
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
