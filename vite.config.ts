import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: './' hace que los archivos se carguen con rutas relativas, así la app
// funciona en GitHub Pages sin depender del nombre del repositorio.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5173, host: true },
  preview: { port: 4173, host: true },
});
