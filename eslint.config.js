import js from '@eslint/js'
import hooks from 'eslint-plugin-react-hooks'
import { defineConfig } from 'eslint/config'
import ts from 'typescript-eslint'

export default defineConfig(
  { ignores: ['out', 'dist', 'dist-ide', 'ide-app', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ts.configs.strict,
  { rules: { '@typescript-eslint/no-non-null-assertion': 'off', 'no-undef': 'off' } },
  { files: ['src/renderer/**'], extends: [hooks.configs.flat.recommended] }
)
