import type { Map as Mapa } from 'leaflet'

/**
 * Saca un mapa de la pantalla. Leaflet termina el acercamiento con un reloj que no se cancela al sacar el mapa:
 * si se sale de la pantalla justo en ese momento, da error. Marcarlo como terminado lo evita.
 */
export function desarmarMapa(mapa: Mapa) {
  mapa.stop()
  ;(mapa as Mapa & { _animatingZoom?: boolean })._animatingZoom = false
  mapa.remove()
}
