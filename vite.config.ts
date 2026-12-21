import { defineConfig } from 'vite';

// base './' keeps asset paths relative so the bundle works inside
// Capacitor's WebView (served from the app assets) as well as the dev server.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1600,
  },
});
