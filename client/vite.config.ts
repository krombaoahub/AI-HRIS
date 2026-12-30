import path from 'path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

function readPort(name: string, fallback: number): number {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a port number from 1 to 65535`);
  }
  return port;
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@app/shared': path.resolve(__dirname, '../shared/src/index.ts'),
      '@': path.resolve(__dirname, 'src'),
    },
    dedupe: ['zod', 'react', 'react-dom'],
  },
  optimizeDeps: { include: ['zod'] },
  server: {
    port: readPort('CLIENT_PORT', 5180),
    strictPort: true,
    proxy: { '/api': process.env.API_PROXY_TARGET || 'http://127.0.0.1:4100' },
    // Only these two directories, so that server/data is never served.
    fs: { allow: [__dirname, path.resolve(__dirname, '../shared')] },
  },
  preview: { port: readPort('CLIENT_PREVIEW_PORT', 4180), strictPort: true },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 15000,
    restoreMocks: true,
    unstubGlobals: true,
  },
});
