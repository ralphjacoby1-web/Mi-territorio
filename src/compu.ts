import { useSyncExternalStore } from 'react'

/** La misma medida que "compu:" en index.css. */
const CONSULTA = '(min-width: 768px) and (min-height: 560px)'

function suscribir(avisar: () => void) {
  const media = window.matchMedia(CONSULTA)
  media.addEventListener('change', avisar)
  return () => media.removeEventListener('change', avisar)
}

/** Si la pantalla es de compu: el menú va al costado y las ventanas se pueden mover. */
export const useCompu = () => useSyncExternalStore(suscribir, () => window.matchMedia(CONSULTA).matches)
