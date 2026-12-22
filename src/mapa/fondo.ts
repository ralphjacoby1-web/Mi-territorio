import L from 'leaflet'
import { esquemaActual, type Esquema } from '../tema'

/** Así viene public/datos/base-pinamar.json: cada línea es [lng, lat, y después cuánto cambia], por un millón. */
export type ArchivoFondo = {
  nombres: string[]
  /** Clase (0 avenida, 1 principal, 2 calle, 3 pasillo o sendero), nombre (-1 sin nombre) y puntos. */
  calles: [number, number, number[]][]
} & Record<Superficie, number[][][]>

const SUPERFICIES = ['bosque', 'verde', 'agua', 'playa', 'mar'] as const
type Superficie = (typeof SUPERFICIES)[number]

/** Puntos en el mundo de Leaflet a zoom 0, dividido 256: van de 0 a 1. */
type Linea = { puntos: Float64Array; caja: [number, number, number, number] }
type Punto = readonly [number, number]
type Calle = Linea & { clase: number; nombre: string }
export type Fondo = { calles: Calle[]; superficies: Record<Superficie, { anillos: Linea[]; caja: Linea['caja'] }[]> }

type Paleta = Record<Superficie | 'tierra' | 'calle' | 'borde' | 'avenida' | 'bordeAvenida' | 'sendero' | 'letra' | 'halo', string>
const PALETAS: Record<Esquema, Paleta> = {
  light: {
    tierra: '#f7f4ed',
    bosque: '#cbe6ae',
    verde: '#d8edbf',
    agua: '#a5dcf3',
    playa: '#f7eccb',
    mar: '#97d6f1',
    calle: '#ffffff',
    borde: '#dfdacd',
    avenida: '#ffe6a3',
    bordeAvenida: '#edcb78',
    sendero: '#e8e3d6',
    letra: '#6b675f',
    halo: '#f7f4ed',
  },
  dark: {
    tierra: '#333e4b',
    bosque: '#1f5b52',
    verde: '#27685c',
    agua: '#20357c',
    playa: '#4a4d4c',
    mar: '#1f3180',
    calle: '#5a6879',
    borde: '#2b3541',
    avenida: '#8c9cba',
    bordeAvenida: '#2b3541',
    sendero: '#445160',
    letra: '#c3cbd8',
    halo: '#2c3642',
  },
}

let pedido: Promise<Fondo> | null = null

/** Las calles, el mar y los bosques de Pinamar (OpenStreetMap, vía Overture Maps). Se piden una sola vez. */
function cargarFondo(): Promise<Fondo> {
  pedido ??= Promise.all([
    fetch('/datos/base-pinamar.json').then((r) => {
      if (!r.ok) throw new Error('No se pudo cargar el fondo del mapa.')
      return r.json() as Promise<ArchivoFondo>
    }),
    // Los nombres se miden con esta letra; si no llega, sirve la del sistema.
    document.fonts?.load('500 12px "Inter Variable"').catch(() => {}),
  ])
    .then(([archivo]) => leerFondo(archivo))
    .catch((err: unknown) => {
      pedido = null
      throw err
    })
  return pedido
}

export function leerFondo(archivo: ArchivoFondo): Fondo {
  const superficies = {} as Fondo['superficies']
  for (const s of SUPERFICIES)
    superficies[s] = archivo[s].map((poligono) => {
      const anillos = poligono.map(leerLinea)
      return { anillos, caja: anillos[0].caja }
    })
  return {
    superficies,
    calles: archivo.calles.map(([clase, nombre, puntos]) => ({ ...leerLinea(puntos), clase, nombre: nombre < 0 ? '' : nombreCorto(archivo.nombres[nombre]) })),
  }
}

function leerLinea(crudos: number[]): Linea {
  const puntos = new Float64Array(crudos.length)
  const caja: Linea['caja'] = [Infinity, Infinity, -Infinity, -Infinity]
  let lng = 0
  let lat = 0
  for (let i = 0; i < crudos.length; i += 2) {
    lng += crudos[i]
    lat += crudos[i + 1]
    const x = lng / 1e6 / 360 + 0.5
    const y = 0.5 - Math.asinh(Math.tan((lat / 1e6) * (Math.PI / 180))) / (2 * Math.PI)
    puntos[i] = x
    puntos[i + 1] = y
    caja[0] = Math.min(caja[0], x)
    caja[1] = Math.min(caja[1], y)
    caja[2] = Math.max(caja[2], x)
    caja[3] = Math.max(caja[3], y)
  }
  return { puntos, caja }
}

const nombreCorto = (nombre: string) => nombre.replace(/^Avenida /, 'Av. ')

/** Ancho de cada clase de calle en píxeles. */
function anchoDe(clase: number, zoom: number): number {
  const base = [3.1, 2.1, 1.4, 0.7][clase]
  return base * Math.pow(zoom < 15 ? 1.45 : 1.62, zoom - 13.5)
}

export type Cartel = { texto: string; x: number; y: number; angulo: number; largo: number; clase: number }

/**
 * Dónde va el nombre de cada calle a un zoom: sobre un tramo casi derecho, repetido cada tanto y sin pisarse.
 * Se calcula para todo Pinamar y no por cuadro, así ningún nombre queda cortado entre dos.
 * `numeros` son los puntos donde va el número de cada territorio: los nombres los esquivan.
 */
export function ubicarCarteles(calles: Calle[], zoom: number, medir: (texto: string) => number, numeros: Iterable<Punto> = []): Cartel[] {
  if (zoom < 14) return []
  const escala = 256 * 2 ** zoom
  const carteles: Cartel[] = []
  const ocupado = new Map<string, true>()
  const LADO = 14
  for (const [x, y] of numeros) {
    const [cx, cy] = [Math.round((x * escala) / LADO), Math.round((y * escala) / LADO)]
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) ocupado.set(`${cx + i},${cy + j}`, true)
  }
  for (const calle of [...calles].sort((a, b) => a.clase - b.clase)) {
    if (!calle.nombre || calle.clase > (zoom >= 17 ? 3 : zoom >= 16 ? 2 : 1)) continue
    const largo = medir(calle.nombre)
    const p = calle.puntos
    // Largo recorrido hasta cada punto.
    const hasta = [0]
    for (let i = 2; i < p.length; i += 2) hasta.push(hasta[i / 2 - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) * escala)
    const total = hasta[hasta.length - 1]
    if (total < largo + 8) continue
    const en = (d: number): [number, number] => {
      let i = 1
      while (i < hasta.length - 1 && hasta[i] < d) i++
      const t = (d - hasta[i - 1]) / (hasta[i] - hasta[i - 1] || 1)
      const j = i * 2
      return [(p[j - 2] + (p[j] - p[j - 2]) * t) * escala, (p[j - 1] + (p[j + 1] - p[j - 1]) * t) * escala]
    }
    const PASO = 24
    let desde = total < 480 ? Math.max(0, (total - largo) / 2 - 2 * PASO) : 60
    while (desde + largo <= total) {
      const a = en(desde)
      const b = en(desde + largo)
      const derecho = Math.hypot(b[0] - a[0], b[1] - a[1])
      const medio = en(desde + largo / 2)
      const x = (a[0] + b[0]) / 2
      const y = (a[1] + b[1]) / 2
      const celdas: string[] = []
      for (let d = -8; d <= largo + 8; d += LADO / 2) {
        const cx = Math.round((a[0] + ((b[0] - a[0]) * d) / largo) / LADO)
        const cy = Math.round((a[1] + ((b[1] - a[1]) * d) / largo) / LADO)
        celdas.push(`${cx},${cy}`)
      }
      if (derecho < largo * 0.985 || Math.hypot(medio[0] - x, medio[1] - y) > 3 || celdas.some((c) => ocupado.has(c))) {
        desde += PASO
        continue
      }
      for (const c of celdas) ocupado.set(c, true)
      let angulo = Math.atan2(b[1] - a[1], b[0] - a[0])
      // Que nunca quede cabeza abajo.
      if (angulo > Math.PI / 2) angulo -= Math.PI
      else if (angulo <= -Math.PI / 2) angulo += Math.PI
      carteles.push({ texto: calle.nombre, x, y, angulo, largo, clase: calle.clase })
      desde += largo + 420
    }
  }
  return carteles
}

const letraDe = (zoom: number) => `500 ${zoom >= 18 ? 14 : zoom >= 16 ? 12.5 : 11}px "Inter Variable", system-ui, sans-serif`

/**
 * El fondo del mapa, dibujado en la app: sin pedirle imágenes a nadie, así también anda sin internet.
 * Va en dos capas: el dibujo abajo de los territorios y los nombres de las calles arriba, para que se lean.
 */
export const CapaFondo = L.GridLayer.extend({
  options: { que: 'dibujo', maxZoom: 20, updateWhenZooming: false, keepBuffer: 1 },

  onAdd(this: L.GridLayer & { _pintarTierra: () => void }, mapa: L.Map) {
    this._pintarTierra()
    return L.GridLayer.prototype.onAdd.call(this, mapa)
  },

  /** Al cambiar de claro a oscuro. */
  repintar(this: L.GridLayer & { _pintarTierra: () => void }) {
    this._pintarTierra()
    this.redraw()
  },

  /** Leaflet estira lo anterior hasta tener lo nuevo: los nombres quedarían gigantes y encimados con los nuevos. */
  _setZoomTransform(this: L.GridLayer & { _map: L.Map; options: Opciones }, nivel: { el: HTMLElement; zoom: number }, centro: L.LatLng, zoom: number) {
    const base = L.GridLayer.prototype as unknown as { _setZoomTransform: (n: typeof nivel, c: L.LatLng, z: number) => void }
    base._setZoomTransform.call(this, nivel, centro, zoom)
    if (this.options.que === 'nombres') nivel.el.style.visibility = Math.abs(zoom - nivel.zoom) >= 1 ? 'hidden' : ''
  },

  _pintarTierra(this: L.GridLayer & { _map?: L.Map; _mapToAdd?: L.Map }) {
    const mapa = this._map ?? this._mapToAdd
    if (mapa) mapa.getContainer().style.background = PALETAS[esquemaActual()].tierra
  },

  createTile(this: L.GridLayer & { options: Opciones }, coords: L.Coords, listo: L.DoneCallback) {
    const cuadro = document.createElement('canvas')
    const pintar = this.options.que === 'nombres' ? escribirNombres : dibujar
    // Un poco más de detalle que la pantalla, porque los zooms intermedios estiran el dibujo.
    const densidad = Math.min(2.5, (window.devicePixelRatio || 1) * 1.4)
    cuadro.width = cuadro.height = Math.round(256 * densidad)
    cargarFondo().then(
      (fondo) => {
        const c = cuadro.getContext('2d')
        if (c) {
          c.scale(cuadro.width / 256, cuadro.width / 256)
          pintar(c, fondo, coords)
        }
        listo(undefined, cuadro)
      },
      (err: Error) => listo(err, cuadro),
    )
    return cuadro
  },
}) as unknown as new (opciones: Opciones) => L.GridLayer & { repintar: () => void }

type Opciones = L.GridLayerOptions & { que: 'dibujo' | 'nombres' }

const cartelesPorZoom = new Map<number, Cartel[]>()
const centros = new Map<number, Punto>()

/** Anota dónde va el número de cada territorio. Si alguno es nuevo o se movió, vuelve a escribir las calles de ese mapa. */
export function esquivarNumeros(mapa: L.Map, numeros: Iterable<[number, L.LatLng]>) {
  let cambio = false
  for (const [numero, lugar] of numeros) {
    const { x, y } = mapa.project(lugar, 0).divideBy(256)
    const antes = centros.get(numero)
    if (antes && Math.hypot(antes[0] - x, antes[1] - y) < 1e-7) continue
    centros.set(numero, [x, y])
    cambio = true
  }
  if (!cambio) return
  cartelesPorZoom.clear()
  mapa.eachLayer((capa) => {
    if (capa instanceof CapaFondo && (capa.options as Opciones).que === 'nombres') capa.redraw()
  })
}

function dibujar(c: CanvasRenderingContext2D, fondo: Fondo, { x, y, z }: L.Coords) {
  const color = PALETAS[esquemaActual()]
  const escala = 256 * 2 ** z
  const [dx, dy] = [x * 256, y * 256]
  const margen = 40 / escala
  const caja = [dx / escala - margen, dy / escala - margen, (dx + 256) / escala + margen, (dy + 256) / escala + margen]
  const seVe = (b: Linea['caja']) => b[2] >= caja[0] && b[0] <= caja[2] && b[3] >= caja[1] && b[1] <= caja[3]
  const trazar = ({ puntos }: Linea) => {
    c.moveTo(puntos[0] * escala - dx, puntos[1] * escala - dy)
    for (let i = 2; i < puntos.length; i += 2) c.lineTo(puntos[i] * escala - dx, puntos[i + 1] * escala - dy)
  }

  c.fillStyle = color.tierra
  c.fillRect(0, 0, 256, 256)
  for (const s of SUPERFICIES) {
    c.fillStyle = color[s]
    for (const poligono of fondo.superficies[s]) {
      if (!seVe(poligono.caja)) continue
      c.beginPath()
      for (const anillo of poligono.anillos) trazar(anillo)
      c.fill('evenodd')
    }
  }

  c.lineCap = c.lineJoin = 'round'
  const visibles = fondo.calles.filter((calle) => seVe(calle.caja) && (calle.clase < 3 || z >= 15))
  const pasada = (clase: number, grosor: number, trazo: string) => {
    c.beginPath()
    for (const calle of visibles) if (calle.clase === clase) trazar(calle)
    c.lineWidth = grosor
    c.strokeStyle = trazo
    c.stroke()
  }
  // Primero todos los bordes y después las calles, para que las esquinas queden abiertas.
  for (const clase of [2, 1, 0]) pasada(clase, anchoDe(clase, z) + (z >= 15 ? 2.2 : 1.2), clase === 0 ? color.bordeAvenida : color.borde)
  pasada(3, anchoDe(3, z), color.sendero)
  for (const clase of [2, 1, 0]) pasada(clase, anchoDe(clase, z), clase === 0 ? color.avenida : color.calle)
}

function escribirNombres(c: CanvasRenderingContext2D, fondo: Fondo, { x, y, z }: L.Coords) {
  const color = PALETAS[esquemaActual()]
  const [dx, dy] = [x * 256, y * 256]
  c.font = letraDe(z)
  let carteles = cartelesPorZoom.get(z)
  if (!carteles) {
    carteles = ubicarCarteles(fondo.calles, z, (texto) => c.measureText(texto).width, centros.values())
    cartelesPorZoom.set(z, carteles)
  }
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineWidth = 3
  c.strokeStyle = color.halo
  c.fillStyle = color.letra
  for (const cartel of carteles) {
    const [px, py, radio] = [cartel.x - dx, cartel.y - dy, cartel.largo / 2 + 8]
    if (px < -radio || px > 256 + radio || py < -radio || py > 256 + radio) continue
    c.save()
    c.translate(px, py)
    c.rotate(cartel.angulo)
    // Si la calle es más ancha que la letra no hace falta el halo.
    if (anchoDe(cartel.clase, z) < 14) c.strokeText(cartel.texto, 0, 0)
    c.fillText(cartel.texto, 0, 0)
    c.restore()
  }
}
