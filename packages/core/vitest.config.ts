import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  resolve: { alias: { '@rafiq/shared-types': r('../shared-types/src/index.ts'), '@rafiq/design-tokens': r('../design-tokens/src/index.ts'), '@rafiq/quran-text': r('../quran-text/src/index.ts') } },
  test: { include: ['test/**/*.test.ts'] },
});
