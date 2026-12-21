import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// El mapa está de fondo en todas las pantallas y Leaflet necesita un navegador de verdad.
vi.mock('../mapa/MapaTerritorios', () => ({ MapaTerritorios: () => null }))

afterEach(() => {
  cleanup()
  localStorage.clear()
})

// jsdom no trae matchMedia (lo usa el modo claro/oscuro).
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
})
