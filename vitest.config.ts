import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const webSrc = fileURLToPath(new URL('./frontend/src/', import.meta.url));

export default defineConfig({
  test: {
    testTimeout: 10_000,
    projects: [
      {
        test: {
          name: 'server',
          environment: 'node',
          include: [
            'packages/**/*.test.ts',
            'backend/src/**/*.test.ts',
          ],
          setupFiles: ['./backend/src/setup.ts'],
        },
      },
      {
        oxc: { jsx: { runtime: 'automatic' } },
        resolve: { alias: [{ find: /^@\//, replacement: webSrc }] },
        test: {
          name: 'web',
          environment: 'jsdom',
          include: ['frontend/**/*.test.{ts,tsx}'],
          setupFiles: ['./frontend/vitest.setup.ts'],
          css: false,
        },
      },
    ],
  },
});
