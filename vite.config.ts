import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Mi territorio',
        short_name: 'Mi territorio',
        description: 'Territorios de predicación de la congregación',
        lang: 'es-AR',
        start_url: '/',
        display: 'standalone',
        background_color: '#0a0a0a',
        theme_color: '#0a0a0a',
        icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        // La letra también, para que se vea igual sin internet.
        globPatterns: ['**/*.{js,css,html}', '**/{geist,funnel-display}-latin-wght-normal-*.woff2'],
        navigateFallback: '/index.html',
        // Calles y manzanas: quedan guardadas para usarlas sin internet.
        runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.startsWith('/datos/'), handler: 'StaleWhileRevalidate', options: { cacheName: 'datos' } }],
      },
    }),
  ],
})
