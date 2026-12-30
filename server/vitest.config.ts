import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@app/shared': path.resolve(__dirname, '../shared/src/index.ts') },
    dedupe: ['zod'],
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
