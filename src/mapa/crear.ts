import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { alCambiarTema } from '../tema'
import { desarmarMapa } from './desarmar'
import { CapaFondo } from './fondo'

/** Lo que se ve al alejar del todo: Pinamar, de la frontera norte a Ostende. */
const PINAMAR = L.latLngBounds([-37.142, -56.915], [-37.064, -56.815])
/** Hasta dónde se puede arrastrar. Es más grande para poder correr del medio un territorio de la orilla. */
const HASTA = L.latLngBounds([-37.162, -56.94], [-37.044, -56.79])

/** Crea el mapa que usan todas las pantallas: el fondo de Pinamar, sus límites y los controles. */
export function crearMapa(contenedor: HTMLElement, zoom: L.ControlPosition): { mapa: L.Map; desarmar: () => void } {
  const mapa = L.map(contenedor, { zoomControl: false, zoomSnap: 0.5, maxZoom: 20, maxBounds: HASTA, maxBoundsViscosity: 1 })
  mapa.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>')
  L.control.zoom({ position: zoom, zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(mapa)
  const nombres = mapa.createPane('nombres')
  // Entre los territorios (400) y sus números (650), sin frenar los toques.
  nombres.style.zIndex = '450'
  nombres.style.pointerEvents = 'none'
  const capasFondo = [new CapaFondo({ que: 'dibujo' }), new CapaFondo({ que: 'nombres', pane: 'nombres' })]
  for (const capa of capasFondo) capa.addTo(mapa)
  const soltarTema = alCambiarTema(() => capasFondo.forEach((capa) => capa.repintar()))

  // Alejado del todo entra justo Pinamar, sea cual sea el tamaño del mapa.
  const ajustar = () => {
    mapa.invalidateSize()
    const { x, y } = mapa.getSize()
    if (x && y) mapa.setMinZoom(mapa.getBoundsZoom(PINAMAR))
  }
  mapa.fitBounds(PINAMAR, { animate: false })
  ajustar()
  const observador = new ResizeObserver(ajustar)
  observador.observe(contenedor)

  return {
    mapa,
    desarmar: () => {
      observador.disconnect()
      soltarTema()
      desarmarMapa(mapa)
    },
  }
}

/** Si un punto está en la parte del mapa que se puede ver. */
export const estaEnElMapa = (lat: number, lng: number) => HASTA.contains([lat, lng])

/**
 * Muestra los números que entran sin pisarse: al alejar quedan algunos y al acercar aparecen todos.
 * Los destacados tienen prioridad.
 */
export function acomodarNumeros(mapa: L.Map, capas: Map<number, L.Polygon>, destacados: ReadonlySet<number>) {
  const zoom = mapa.getZoom()
  const contenedor = mapa.getContainer()
  contenedor.classList.toggle('numeros-chicos', zoom < 14.5)
  contenedor.classList.toggle('numeros-grandes', zoom >= 16.5)
  const [alto, digito, relleno] = zoom < 14.5 ? [17, 6.5, 9] : zoom < 16.5 ? [23, 8, 15] : [29, 9.5, 19]
  const puestos: { x: number; y: number; ancho: number }[] = []
  const orden = [...capas].sort(([a], [b]) => Number(destacados.has(b)) - Number(destacados.has(a)) || a - b)
  for (const [numero, capa] of orden) {
    const cartel = capa.getTooltip()
    const elemento = cartel?.getElement()
    const lugar = cartel?.getLatLng()
    if (!elemento || !lugar) continue
    const { x, y } = mapa.project(lugar, zoom)
    const ancho = String(numero).length * digito + relleno
    const pisa = puestos.some((p) => Math.abs(p.y - y) < alto && Math.abs(p.x - x) < (p.ancho + ancho) / 2)
    elemento.classList.toggle('numero-destacado', destacados.has(numero))
    elemento.classList.toggle('numero-oculto', pisa)
    if (!pisa) puestos.push({ x, y, ancho })
  }
}
