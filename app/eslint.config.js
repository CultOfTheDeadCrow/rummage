// Flat config: Expo's preset, Prettier through ESLint, and the project guards.
//  - icons and fonts only by deep import (RESEARCH Pitfalls 3 and 4)
//  - storage engines only inside src/data/engines and src/spike (APP-02)
//  - no hex colour literals outside src/theme (D-09)
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettier = require('eslint-plugin-prettier/recommended');

const ICON_FONT_PATHS = [
  {
    name: 'lucide-react-native',
    message: 'Import one icon from lucide-react-native/icons/<name> inside src/components/Icon.tsx',
  },
  {
    name: '@expo-google-fonts/inter',
    message: 'Import one weight by deep path in src/theme/fonts.ts',
  },
  {
    name: '@expo-google-fonts/space-grotesk',
    message: 'Import one weight by deep path in src/theme/fonts.ts',
  },
];

const ENGINE_PATHS = [
  {
    name: 'dexie',
    message: 'Storage engines live in src/data/engines; screens use useRepositories()',
  },
  {
    name: 'expo-sqlite',
    message: 'Storage engines live in src/data/engines; screens use useRepositories()',
  },
];

const NODE_GLOBALS = {
  require: 'readonly',
  module: 'writable',
  exports: 'writable',
  __dirname: 'readonly',
  __filename: 'readonly',
  process: 'readonly',
  console: 'readonly',
  Buffer: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  URL: 'readonly',
  fetch: 'readonly',
};

const JEST_GLOBALS = {
  jest: 'readonly',
  describe: 'readonly',
  it: 'readonly',
  test: 'readonly',
  expect: 'readonly',
  beforeAll: 'readonly',
  afterAll: 'readonly',
  beforeEach: 'readonly',
  afterEach: 'readonly',
};

const HEX_LITERAL = '^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$';
const HEX_IN_TEMPLATE = '#[0-9A-Fa-f]{3,8}\\b';

module.exports = defineConfig([
  expoConfig,
  prettier,
  {
    ignores: ['dist/*', '.expo/*', 'playwright-report/*', 'test-results/*'],
  },
  {
    rules: {
      'no-restricted-imports': ['error', { paths: [...ICON_FONT_PATHS, ...ENGINE_PATHS] }],
    },
  },
  {
    // The engines and the spike harness are the only places that may import the storage packages.
    files: ['src/data/engines/**', 'src/spike/**'],
    rules: {
      'no-restricted-imports': ['error', { paths: ICON_FONT_PATHS }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/theme/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: `Literal[value=/${HEX_LITERAL}/]`,
          message: 'Colours come from useTheme(); hex literals only in src/theme',
        },
        {
          selector: `TemplateElement[value.raw=/${HEX_IN_TEMPLATE}/]`,
          message: 'Colours come from useTheme(); hex literals only in src/theme',
        },
      ],
    },
  },
  {
    files: ['scripts/**', 'e2e/**', '*.config.{js,ts}'],
    languageOptions: { globals: NODE_GLOBALS },
  },
  {
    files: ['**/__tests__/**', '**/*.test.{js,ts,tsx}'],
    languageOptions: { globals: { ...NODE_GLOBALS, ...JEST_GLOBALS } },
  },
]);
