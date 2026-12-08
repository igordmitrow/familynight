import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  envDir: '../..',
  plugins: [react()],
  server: {
    // Vite matches hostnames here (without scheme); wildcard subdomains allow
    // changing ngrok tunnel URLs while keeping the host check enabled.
    allowedHosts: ['.ngrok-free.app', '.ngrok.app', '.ngrok-free.dev'],
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true },
    },
  },
});
