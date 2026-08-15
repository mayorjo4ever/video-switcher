import { defineConfig } from 'vite';

// https://vitejs.dev/config
export default defineConfig({
  build: {
    rollupOptions: {
      // ws optionally uses these two native add-ons for a perf boost and
      // falls back gracefully at runtime if they're absent - they're not
      // actually installed here, so Vite must not try to resolve/bundle
      // them at build time (that's what throws "Could not resolve").
      external: ['bufferutil', 'utf-8-validate'],
    },
  },
});
