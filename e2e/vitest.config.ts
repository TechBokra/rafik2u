import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  resolve: {
    alias: [
      { find: '@rafiq/shared-types', replacement: r('../packages/shared-types/src/index.ts') },
      { find: '@rafiq/core', replacement: r('../packages/core/src/index.ts') },
      { find: '@rafiq/web-repo', replacement: r('../packages/web-shared/src/studentRepo.ts') },
      { find: '@rafiq/web-deletion', replacement: r('../packages/web-shared/src/accountDeletion.ts') },
      // The shared repo lives outside this package; resolve its SDK imports from here.
      { find: /^firebase\/(.*)$/, replacement: r('./node_modules/firebase/$1') },
    ],
  },
  test: { include: ['live.test.ts'], testTimeout: 60_000, hookTimeout: 60_000, sequence: { concurrent: false } },
});
