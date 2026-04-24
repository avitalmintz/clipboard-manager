import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  build: {
    outDir: 'dist/main',
    emptyOutDir: false,
    lib: {
      entry: path.resolve(__dirname, 'src/main.js'),
      formats: ['cjs'],
      fileName: () => 'main.js',
    },
    rollupOptions: {
      external: [
        'electron',
        'better-sqlite3',
        'path',
        'node:path',
        'node:crypto',
        'fs',
        'node:fs',
        '@anthropic-ai/sdk',
        'active-win',
      ],
    },
    minify: false,
    sourcemap: true,
  },
});
