import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { alCambiarTema } from '../tema'
import { desarmarMapa } from './desarmar'
import { CapaFondo, esquivarNumeros } from './fondo'

/** Lo que se ve al alejar del todo: Pinamar, de la frontera norte a Ostende. */
const PINAMAR = L.latLngBounds([-37.142, -56.915], [-37.064, -56.815])
/** Hasta dónde se puede arrastrar. Es más grande para poder correr del medio un territorio de la orilla. */
const HASTA = L.latLngBounds([-37.162, -56.94], [-37.044, -56.79])
/** En la compu una ventana tapa la izquierda del mapa: hay que poder correrlo hasta que se vean los territorios. */
const HASTA_CON_VENTANA = L.latLngBounds([-37.162, -57.0], [-37.044, -56.79])

/** Avisa si hay una ventana tapando un costado del mapa. */
export const dejarLugar = (mapa: L.Map, ventana: boolean) => mapa.setMaxBounds(ventana ? HASTA_CON_VENTANA : HASTA)

/** Crea el mapa que usan todas las pantallas: el fondo de Pinamar, sus límites y los controles. */
export function crearMapa(contenedor: HTMLElement, zoom: L.ControlPosition): { mapa: L.Map; desarmar: () => void } {
  const mapa = L.map(contenedor, { zoomControl: false, zoomSnap: 0.5, maxZoom: 20, maxBounds: HASTA, maxBoundsViscosity: 1 })
  mapa.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>')
  L.control.zoom({ position: zoom, zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(mapa)
  // El punto de encuentro y dónde está uno, arriba de los números (650).
  mapa.createPane('puntos').style.zIndex = '655'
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

/** El cartel de un territorio: su número y, si es personal, al lado el nombre de quien lo tiene. */
export function ponerCartel(capa: L.Polygon, numero: number, personal?: string, clase = personal ? 'numero-personal' : '') {
  const texto = document.createElement('span')
  if (personal) {
    const nombre = document.createElement('span')
    nombre.className = 'nombre-personal'
    nombre.textContent = personal
    texto.append(nombre)
  }
  const cifra = document.createElement('span')
  cifra.className = 'el-numero'
  cifra.textContent = String(numero)
  texto.append(cifra)
  capa.unbindTooltip()
  capa.bindTooltip(texto, { permanent: true, direction: 'center', className: `numero-territorio ${clase}` })
}

type Carteles = {
  /** El territorio elegido: lleva un globo grande. */
  globo?: number | null
  /** Los de una salida: el número va en un círculo azul. */
  marcas?: ReadonlySet<number>
  /** Los de las otras salidas: en un círculo gris. */
  otras?: ReadonlySet<number>
  personales?: ReadonlyMap<number, string>
}

const NINGUNO: ReadonlySet<number> = new Set()

/**
 * Muestra los números que entran sin pisarse: al alejar quedan algunos y al acercar aparecen todos.
 * Primero van los que hay que encontrar: el elegido, los de la salida y los personales.
 */
export function acomodarNumeros(mapa: L.Map, capas: Map<number, L.Polygon>, { globo = null, marcas = NINGUNO, otras = NINGUNO, personales = new Map() }: Carteles) {
  const zoom = mapa.getZoom()
  const contenedor = mapa.getContainer()
  contenedor.classList.toggle('numeros-chicos', zoom < 14.5)
  contenedor.classList.toggle('numeros-grandes', zoom >= 16.5)
  const [alto, digito, circulo] = zoom < 14.5 ? [14, 7, 25] : zoom < 16.5 ? [18, 8.4, 28] : [24, 11, 34]
  const anchoNombre = zoom < 14.5 ? 92 : 150
  type Caja = { x: number; y: number; ancho: number; alto: number; circulo: boolean }
  const puestos: Caja[] = []
  const lugares: [number, L.LatLng][] = []
  const prioridad = (n: number) => (n === globo ? 4 : marcas.has(n) ? 3 : otras.has(n) ? 2 : personales.has(n) ? 1 : 0)
  const orden = [...capas].sort(([a], [b]) => prioridad(b) - prioridad(a) || a - b)
  for (const [numero, capa] of orden) {
    const cartel = capa.getTooltip()
    const elemento = cartel?.getElement()
    const lugar = cartel?.getLatLng()
    if (!elemento || !lugar) continue
    lugares.push([numero, lugar])
    const { x, y } = mapa.project(lugar, zoom)
    const nivel = prioridad(numero)
    const nombre = personales.get(numero)
    // El nombre va a la izquierda del círculo.
    const deNombre = nombre ? Math.min(nombre.length * 7.4, anchoNombre) + 5 : 0
    const caja: Caja =
      nivel === 4
        ? { x, y: y - 32, ancho: 58, alto: 82, circulo: true }
        : nivel > 0
          ? { x: x - deNombre / 2, y, ancho: circulo + deNombre, alto: circulo, circulo: true }
          : { x, y, ancho: String(numero).length * digito + 5, alto, circulo: false }
    // Los círculos se pueden encimar un poco entre ellos, y de la salida elegida no puede faltar ninguno.
    const pisa = nivel !== 3 && puestos.some((p) => {
      const cede = p.circulo && caja.circulo && nivel < 4 ? 0.45 : 1
      return Math.abs(p.y - y) < ((p.alto + caja.alto) / 2) * cede && Math.abs(p.x - caja.x) < ((p.ancho + caja.ancho) / 2) * cede
    })
    elemento.classList.toggle('numero-globo', nivel === 4)
    elemento.classList.toggle('numero-marca', nivel === 3 || nivel === 2)
    elemento.classList.toggle('numero-otra', nivel === 2)
    elemento.classList.toggle('numero-oculto', pisa)
    if (!pisa) puestos.push(caja)
  }
  esquivarNumeros(mapa, lugares)
}

/** El punto de encuentro: un círculo naranja con el dibujo de un lugar. */
export function iconoLugar(elegido = true): L.DivIcon {
  const lado = elegido ? 34 : 22
  return L.divIcon({
    className: '',
    iconSize: [lado, lado],
    html: `<span style="display:grid;place-items:center;width:${lado}px;height:${lado}px;border-radius:50%;background:${elegido ? 'var(--naranja)' : '#6b7280'};color:#fff;border:2px solid #fff;box-sizing:border-box;box-shadow:0 2px 6px rgb(11 24 48/.35)"><svg viewBox="0 0 24 24" width="${lado * 0.58}" height="${lado * 0.58}" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M12 2.3a7.2 7.2 0 0 0-7.2 7.2c0 4.9 5 9.9 6.5 11.7.4.5 1 .5 1.4 0 1.5-1.8 6.5-6.8 6.5-11.7A7.2 7.2 0 0 0 12 2.3zM12 12.3a2.8 2.8 0 1 1 0-5.6 2.8 2.8 0 0 1 0 5.6z"/></svg></span>`,
  })
}

/** Dónde está la persona: el punto azul y, alrededor, el margen de error. */
export function dibujarYo(capa: L.LayerGroup | L.Map, yo: { lat: number; lng: number; precision: number }) {
  const margen = L.circle([yo.lat, yo.lng], { radius: yo.precision, stroke: false, fillColor: 'var(--yo)', fillOpacity: 0.16, interactive: false }).addTo(capa)
  const punto = L.circleMarker([yo.lat, yo.lng], { pane: 'puntos', radius: 9, color: '#ffffff', weight: 3.5, fillColor: 'var(--yo)', fillOpacity: 1, interactive: false }).addTo(capa)
  return { punto, margen }
}
