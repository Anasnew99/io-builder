import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* npm run build      the package for npm, in dist/. React and Material UI come from the project that uses it.
 * npm run build:app  the whole tool as one page, app/index.html. It opens with a double-click and works offline. */
export default defineConfig(({ mode }) =>
  mode === 'app'
    ? { plugins: [react(), viteSingleFile()], build: { outDir: 'app' } }
    : {
        plugins: [react()],
        appType: 'mpa', // a missing examples.local.js is then simply not found
        server: { port: 8090 },
        build: {
          lib: { entry: 'src/index.js', formats: ['es'], fileName: 'index' },
          rollupOptions: { external: [/^react($|\/)/, /^react-dom($|\/)/, /^@mui\//, /^@emotion\//] },
        },
      }
);
