import { useSyncExternalStore } from 'react'

const query = '(prefers-color-scheme: light)'

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

/** Sigue el modo claro u oscuro del celular o la compu (el botón para elegirlo llega con RF21). */
export function useColorScheme(): 'light' | 'dark' {
  return useSyncExternalStore(
    subscribe,
    () => (window.matchMedia(query).matches ? 'light' : 'dark'),
    () => 'dark',
  )
}
