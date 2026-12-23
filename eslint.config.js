import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  globalIgnores(['dist', 'dist-sandbox', 'coverage', '.vitest', '.pre-push', 'test-results', 'playwright-report']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // The plugin's recommended set also has the React Compiler rules. The old components break many
      // of them, and phases 5 to 7 replace those components, so only the two classic rules are on.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',

      // Existing violations. The --max-warnings number in package.json may only go down.
      '@typescript-eslint/no-explicit-any': 'warn',

      'no-new-func': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  { files: ['scripts/**', 'bench/**'], rules: { 'no-console': 'off' } },
  // Playwright fixtures have a callback called `use`, which is not a React hook
  { files: ['e2e/**'], rules: { 'react-hooks/rules-of-hooks': 'off' } },
)
