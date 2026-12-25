// @ts-check
import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'
import { egressRules } from './eslint/egress.js'

export default defineConfig(
  { ignores: ['**/dist/**', '**/dist-test/**', '**/node_modules/**', '**/.turbo/**', '**/.nuxt/**', '**/.output/**'] },
  js.configs.recommended,
  tseslint.configs.strict,
  {
    // NestJS modules are empty classes carrying a @Module() decorator.
    rules: { '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }] },
  },
  egressRules,
)
