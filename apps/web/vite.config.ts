import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': process.env.SKENALOKA_API_ORIGIN || 'http://127.0.0.1:8810' } },
  preview: { proxy: { '/api': process.env.SKENALOKA_API_ORIGIN || 'http://127.0.0.1:8810' } },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
