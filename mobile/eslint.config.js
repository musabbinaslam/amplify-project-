// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    rules: {
      // React Native text is not HTML: apostrophes need no escaping.
      'react/no-unescaped-entities': 'off',
    },
  },
  {
    files: ['__tests__/**'],
    rules: {
      // jest.mock() factories must use require(), and mocks are declared before the imports they affect.
      '@typescript-eslint/no-require-imports': 'off',
      'import/first': 'off',
    },
  },
  {
    ignores: ['dist/*', 'ios/*', 'android/*', '.expo/*', 'node_modules/*'],
  },
]);
