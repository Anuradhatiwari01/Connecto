import base from '@connecto/config/eslint';
import { defineConfig } from 'eslint/config';

export default defineConfig(base, {
  rules: {
    // NestJS injects constructor parameters by their runtime class, so those
    // imports must stay value imports (emitDecoratorMetadata).
    '@typescript-eslint/consistent-type-imports': 'off',
  },
});
