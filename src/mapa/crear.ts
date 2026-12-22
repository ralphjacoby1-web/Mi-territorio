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

/** El rojo de los territorios personales (está en index.css). Ningún otro territorio se pinta así. */
export const COLOR_PERSONAL = 'var(--personal)'

const CANDADO =
  '<svg viewBox="0 0 12 14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 6V4.2a3 3 0 0 1 6 0V6M1.4 6h9.2v7H1.4z"/></svg>'

/** El cartel de un territorio: su número y, si es personal, un candado y el nombre de quien lo tiene. */
export function ponerCartel(capa: L.Polygon, numero: number, personal?: string) {
  const texto = document.createElement('span')
  if (personal) texto.innerHTML = CANDADO
  texto.append(String(numero))
  if (personal) {
    const nombre = document.createElement('span')
    nombre.className = 'nombre-personal'
    nombre.textContent = personal
    texto.append(nombre)
  }
  capa.unbindTooltip()
  capa.bindTooltip(texto, { permanent: true, direction: 'center', className: `numero-territorio ${personal ? 'numero-personal' : ''}` })
}

/**
 * Muestra los números que entran sin pisarse: al alejar quedan algunos y al acercar aparecen todos.
 * Los destacados tienen prioridad, y después los personales, que llevan el nombre al lado.
 */
export function acomodarNumeros(mapa: L.Map, capas: Map<number, L.Polygon>, destacados: ReadonlySet<number>, personales: ReadonlyMap<number, string> = new Map()) {
  const zoom = mapa.getZoom()
  const contenedor = mapa.getContainer()
  contenedor.classList.toggle('numeros-chicos', zoom < 14.5)
  contenedor.classList.toggle('numeros-grandes', zoom >= 16.5)
  contenedor.classList.toggle('mapa-cerca', zoom >= 15)
  const [alto, digito] = zoom < 14.5 ? [14, 6.8] : zoom < 16.5 ? [18, 8] : [24, 11]
  const anchoNombre = zoom < 14.5 ? 76 : zoom < 16.5 ? 130 : Infinity
  const puestos: { x: number; y: number; ancho: number; alto: number }[] = []
  const prioridad = (n: number) => (destacados.has(n) ? 2 : personales.has(n) ? 1 : 0)
  const orden = [...capas].sort(([a], [b]) => prioridad(b) - prioridad(a) || a - b)
  for (const [numero, capa] of orden) {
    const cartel = capa.getTooltip()
    const elemento = cartel?.getElement()
    const lugar = cartel?.getLatLng()
    if (!elemento || !lugar) continue
    const { x, y } = mapa.project(lugar, zoom)
    const nombre = personales.get(numero)
    // El personal suma el candado, el nombre y los bordes de su píldora.
    const ancho = String(numero).length * digito + 5 + (nombre ? Math.min(nombre.length * digito * 0.85, anchoNombre) + digito + 28 : 0)
    const suAlto = nombre ? alto + 8 : alto
    const pisa = puestos.some((p) => Math.abs(p.y - y) < (p.alto + suAlto) / 2 && Math.abs(p.x - x) < (p.ancho + ancho) / 2)
    elemento.classList.toggle('numero-destacado', destacados.has(numero))
    elemento.classList.toggle('numero-oculto', pisa)
    if (!pisa) puestos.push({ x, y, ancho, alto: suAlto })
  }
}
