import { defineConfig } from 'vitest/config';
import path from 'path';

// Tests only cover plain TypeScript logic (no DOM, no React), so the default node
// environment is enough. The alias matches the one in vite.config.ts.
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
