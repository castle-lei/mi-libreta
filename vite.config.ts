import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' hace que los archivos se carguen con rutas relativas, así la app
// funciona igual servida por Django en la raíz que en GitHub Pages.
// El proxy /api → http://127.0.0.1:8000 permite usar `npm run dev:api` y
// `npm run preview` con el backend Django en marcha.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
  preview: {
    port: 4173,
    host: true,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
});
