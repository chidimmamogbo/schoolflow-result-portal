import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // After the Next.js rules, so it switches off ESLint style rules that would fight Prettier.
  prettier,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The end-to-end tests' own build folder and reports (Phase 9).
    ".next-e2e/**",
    ".next-flow/**",
    "test-results/**",
    "playwright-report/**",
  ]),
]);

export default eslintConfig;
