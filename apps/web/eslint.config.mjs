import base from '@connecto/config/eslint';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

export default defineConfig(
  globalIgnores(['.next/**', 'next-env.d.ts']),
  base,
  nextVitals,
  nextTypescript,
  {
    languageOptions: { globals: { ...globals.browser } },
  },
);
