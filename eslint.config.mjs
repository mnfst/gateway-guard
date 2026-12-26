import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['output/'] },
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    rules: {
      'max-lines': ['error', 300],
      'max-lines-per-function': ['error', 50],
    },
  },
  {
    // A `describe` block is one long function that only lists tests.
    files: ['tests/**'],
    rules: { 'max-lines-per-function': 'off' },
  },
];
