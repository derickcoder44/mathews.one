import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Two pages: the site, and the 404 page CloudFront serves for anything else.
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        notfound: resolve(import.meta.dirname, '404.html'),
      },
    },
  },
});
