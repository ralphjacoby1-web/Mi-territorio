import { useSyncExternalStore } from 'react'

/** Modo claro u oscuro. Si el usuario no eligió ninguno, se sigue el del celular o la compu. */
export type Esquema = 'light' | 'dark'

const CLAVE = 'mi-territorio:tema'
const consulta = '(prefers-color-scheme: light)'
const avisos = new Set<() => void>()

function elegido(): Esquema | null {
  try {
    const valor = localStorage.getItem(CLAVE)
    return valor === 'light' || valor === 'dark' ? valor : null
  } catch {
    return null
  }
}

function delSistema(): Esquema {
  return typeof window !== 'undefined' && window.matchMedia?.(consulta).matches ? 'light' : 'dark'
}

export function esquemaActual(): Esquema {
  return elegido() ?? delSistema()
}

/** Pone la clase "dark" en <html> (de eso dependen todos los colores de la app). */
export function aplicarTema() {
  const esquema = esquemaActual()
  document.documentElement.classList.toggle('dark', esquema === 'dark')
  document.documentElement.style.colorScheme = esquema
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', esquema === 'dark' ? '#0a0a0a' : '#ffffff')
}

/** Guarda la elección del usuario en este celular o compu. */
export function elegirTema(esquema: Esquema) {
  try {
    localStorage.setItem(CLAVE, esquema)
  } catch {
    // Sin almacenamiento (modo privado): vale solo hasta cerrar la página.
  }
  aplicarTema()
  avisos.forEach((avisar) => avisar())
}

export function alCambiarTema(avisar: () => void) {
  const media = window.matchMedia?.(consulta)
  const alCambiarSistema = () => {
    aplicarTema()
    avisar()
  }
  media?.addEventListener('change', alCambiarSistema)
  avisos.add(avisar)
  return () => {
    media?.removeEventListener('change', alCambiarSistema)
    avisos.delete(avisar)
  }
}

export function useTema(): Esquema {
  return useSyncExternalStore(alCambiarTema, esquemaActual, () => 'dark')
}
