import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, strictPort: true },
  build: {
    rolldownOptions: {
      output: {
        // Bibliotecas em pedaços próprios: o código do app muda sem invalidar o cache delas,
        // e nenhum pedaço passa do limite de 500 kB do aviso do Vite.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/ },
            { name: 'motion', test: /node_modules[\\/](motion|motion-dom|motion-utils|framer-motion)[\\/]/ },
            { name: 'consultas', test: /node_modules[\\/]@tanstack[\\/]/ },
            { name: 'icones', test: /node_modules[\\/]lucide-react[\\/]/ },
          ],
        },
      },
    },
  },
})
