import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' hace que los archivos se carguen con rutas relativas, así la app
// funciona servida por Django tanto en la raíz como bajo un subdirectorio.
// El proxy /api → Django (puerto 8010 por defecto, o MI_LIBRETA_PORT) permite
// desarrollar con `npm run dev` o `npm run preview` teniendo el backend en marcha.
const apiPort = process.env.MI_LIBRETA_PORT || '8010';
const apiProxy = { '/api': `http://127.0.0.1:${apiPort}` };

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    host: true,
    proxy: apiProxy,
  },
});
