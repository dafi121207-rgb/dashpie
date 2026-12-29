import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/dashpie/' : '/',
  plugins: [react()],
  server: { host: '0.0.0.0' },
  test: {
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
  },
});
