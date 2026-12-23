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
        icons: [
          { src: '/icono-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          // Android recorta este en círculo, gota, etc.: el dibujo va más chico, dentro de la zona segura.
          { src: '/icono-adaptable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // La letra también, para que se vea igual sin internet.
        globPatterns: ['**/*.{js,css,html}', '**/inter-latin-opsz-normal-*.woff2'],
        navigateFallback: '/index.html',
        // Calles y manzanas: quedan guardadas para usarlas sin internet.
        runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.startsWith('/datos/'), handler: 'StaleWhileRevalidate', options: { cacheName: 'datos' } }],
      },
    }),
  ],
})
