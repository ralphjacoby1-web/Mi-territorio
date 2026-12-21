import type { Polygon } from 'geojson'
import { prepararZona, type Punto } from './calles'

/** Un lado de una manzana. */
export type Cuadra = {
  /** Su lugar en el mapa: no cambia aunque se corrija el límite del territorio. */
  clave: string
  calle: string | null
  /** Puntos [lng, lat] por el eje de la calle, siguiendo el borde de la manzana. */
  linea: Punto[]
  /** Los tramos de RedCalles que la forman. */
  tramos: number[]
}

export type Manzana = {
  clave: string
  centro: Punto
  /** El contorno, o el límite del territorio si es la parte que no llega a ser una manzana entera. */
  contorno: Punto[]
  cuadras: Cuadra[]
}

export type RedCalles = {
  /** Tramos de calle de esquina a esquina: puntos [lng, lat]. */
  tramos: { nombre: string | null; puntos: Punto[] }[]
  manzanas: (Manzana & { caja: Caja })[]
}

type Caja = { x0: number; x1: number; y0: number; y1: number }

/** Así viene el archivo de public/datos (lo arma scripts/generar-manzanas.py), con coordenadas × 100.000. */
export type ArchivoManzanas = {
  nombres: string[]
  /** [nombre (-1: sin nombre), [lng, lat, lng, lat, ...]] */
  tramos: [number, number[]][]
  /** [lng, lat, lados]: cada lado es la lista de sus tramos, siguiendo el contorno. */
  manzanas: [number, number, number[][]][]
}

let pedido: Promise<RedCalles> | null = null

/** Las calles y manzanas de la zona (OpenStreetMap, vía Overture Maps). Se piden una sola vez. */
export function cargarRed(): Promise<RedCalles> {
  pedido ??= fetch('/datos/manzanas-norte-pinamar.json')
    .then((r) => {
      if (!r.ok) throw new Error('No se pudieron cargar las manzanas.')
      return r.json() as Promise<ArchivoManzanas>
    })
    .then(leerRed)
    .catch((err: unknown) => {
      pedido = null
      throw err
    })
  return pedido
}

export function leerRed(archivo: ArchivoManzanas): RedCalles {
  const tramos = archivo.tramos.map(([n, c]) => ({
    nombre: n < 0 ? null : archivo.nombres[n],
    puntos: Array.from({ length: c.length / 2 }, (_, i): Punto => [c[i * 2] / 1e5, c[i * 2 + 1] / 1e5]),
  }))
  return {
    tramos,
    manzanas: archivo.manzanas.map(([lng, lat, lados]) => {
      const recorrido = encadenar(lados.flat().map((i) => tramos[i].puntos))
      let desde = 0
      const cuadras = lados.map((ids): Cuadra => {
        const linea = pegar(recorrido.slice(desde, (desde += ids.length)))
        return { clave: claveDe(mitad(linea)), calle: nombreDe(ids, tramos), linea, tramos: ids }
      })
      const contorno = pegar(recorrido)
      return { clave: `${lng},${lat}`, centro: [lng / 1e5, lat / 1e5], contorno, cuadras, caja: cajaDe(contorno) }
    }),
  }
}

/** Con esta parte adentro del límite, la manzana es del territorio. */
const PARTE_MINIMA = 0.5
/** Si más de esta parte del territorio no la cubre ninguna manzana entera, se suma lo que falta. */
const RESTO_MINIMO = 0.08
/** Metros hacia adentro de la manzana para saber si un lado da al territorio. */
const HACIA_ADENTRO = 8

/**
 * Las manzanas de un territorio, de norte a sur. Se calculan con el límite vigente, que el encargado
 * corrige en el mapa. Donde el límite corta una manzana grande (por ejemplo contra el bosque o la playa),
 * los lados que dan adentro se juntan en una más, con clave "resto".
 */
export function manzanasDeTerritorio(limite: Polygon, red: RedCalles): Manzana[] {
  const zona = prepararZona(limite)
  const adentro = (p: Punto) => zona.contiene(zona.aMetros(p))
  const caja = cajaDe(limite.coordinates[0] as Punto[])
  const cerca = red.manzanas.filter((m) => m.caja.x0 <= caja.x1 && m.caja.x1 >= caja.x0 && m.caja.y0 <= caja.y1 && m.caja.y1 >= caja.y0)

  const enteras: Manzana[] = []
  const partidas: Manzana[] = []
  for (const m of cerca) {
    const puntos = grilla(m.caja, 14).filter((p) => contiene(m.contorno, p))
    const parte = puntos.length ? puntos.filter(adentro).length / puntos.length : adentro(m.centro) ? 1 : 0
    if (parte >= PARTE_MINIMA) enteras.push(m)
    else partidas.push(m)
  }

  const delTerritorio = grilla(caja, 24).filter(adentro)
  const sinCubrir = delTerritorio.filter((p) => !enteras.some((m) => contiene(m.contorno, p)))
  if (enteras.length === 0 || sinCubrir.length > delTerritorio.length * RESTO_MINIMO) {
    const cuadras = partidas.filter((m) => sinCubrir.some((p) => contiene(m.contorno, p))).flatMap((m) => ladosAdentro(m, adentro, red))
    const contorno = limite.coordinates[0] as Punto[]
    if (cuadras.length === 0 && enteras.length === 0) cuadras.push({ clave: 'zona', calle: null, linea: contorno, tramos: [] })
    if (cuadras.length > 0) enteras.push({ clave: 'resto', centro: sinCubrir[Math.floor(sinCubrir.length / 2)] ?? contorno[0], contorno, cuadras })
  }
  return enteras
    .map(({ clave, centro, contorno, cuadras }) => ({ clave, centro, contorno, cuadras }))
    .sort((a, b) => b.centro[1] - a.centro[1] || a.centro[0] - b.centro[0])
}

/** Los pedazos de cada lado que dan a la parte de la manzana que está adentro del territorio. */
function ladosAdentro(m: Manzana, adentro: (p: Punto) => boolean, red: RedCalles): Cuadra[] {
  const signo = sentidoDe(m.contorno)
  return m.cuadras.flatMap((c) => {
    const lineas = encadenarDesde(c.linea[0], c.tramos.map((i) => red.tramos[i].puntos))
    const grupos: number[][] = []
    lineas.forEach((linea, k) => {
      const corrida = correr(linea, HACIA_ADENTRO, signo)
      const muestras = corrida.slice(1).flatMap((b, i) => [0.2, 0.5, 0.8].map((f): Punto => [corrida[i][0] + (b[0] - corrida[i][0]) * f, corrida[i][1] + (b[1] - corrida[i][1]) * f]))
      if (muestras.filter(adentro).length * 2 < muestras.length) return
      const ultimo = grupos[grupos.length - 1]
      if (ultimo && ultimo[ultimo.length - 1] === k - 1) ultimo.push(k)
      else grupos.push([k])
    })
    return grupos.map((ks): Cuadra => {
      const linea = pegar(ks.map((k) => lineas[k]))
      const tramos = ks.map((k) => c.tramos[k])
      // Los dos lados de una misma calle pueden estar en el resto: la clave lleva también la manzana.
      return { clave: `${m.clave}:${claveDe(mitad(linea))}`, calle: nombreDe(tramos, red.tramos), linea, tramos }
    })
  })
}

// --- Geometría -------------------------------------------------------------------

const METROS_LAT = 111_000
const metrosLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180)

export function metrosEntre(a: Punto, b: Punto): number {
  return Math.hypot((b[0] - a[0]) * metrosLng(a[1]), (b[1] - a[1]) * METROS_LAT)
}

export function largoDe(linea: Punto[]): number {
  let largo = 0
  for (let i = 1; i < linea.length; i++) largo += metrosEntre(linea[i - 1], linea[i])
  return largo
}

/** El punto que está a esa distancia (en metros) del comienzo de la línea. */
export function puntoA(linea: Punto[], metros: number): Punto {
  let falta = metros
  for (let i = 1; i < linea.length; i++) {
    const d = metrosEntre(linea[i - 1], linea[i])
    if (falta <= d && d > 0) {
      const f = falta / d
      return [linea[i - 1][0] + (linea[i][0] - linea[i - 1][0]) * f, linea[i - 1][1] + (linea[i][1] - linea[i - 1][1]) * f]
    }
    falta -= d
  }
  return linea[linea.length - 1]
}

const mitad = (linea: Punto[]) => puntoA(linea, largoDe(linea) / 2)
const claveDe = ([lng, lat]: Punto) => `${Math.round(lng * 1e5)},${Math.round(lat * 1e5)}`

/** 1 si el contorno va en contra de las agujas del reloj (lo de adentro queda a la izquierda), -1 si no. */
export function sentidoDe(contorno: Punto[]): 1 | -1 {
  let area = 0
  const [x0, y0] = contorno[0]
  for (let i = 1; i < contorno.length; i++) {
    const [a, b] = [contorno[i - 1], contorno[i]]
    area += (a[0] - x0) * (b[1] - y0) - (b[0] - x0) * (a[1] - y0)
  }
  return area >= 0 ? 1 : -1
}

/** Corre una línea unos metros hacia la izquierda (signo 1) o la derecha (-1). */
export function correr(linea: Punto[], metros: number, signo: 1 | -1): Punto[] {
  const kx = metrosLng(linea[0][1])
  const normal = (a: Punto, b: Punto) => {
    const dx = (b[0] - a[0]) * kx
    const dy = (b[1] - a[1]) * METROS_LAT
    const l = Math.hypot(dx, dy) || 1
    return [(-dy / l) * signo, (dx / l) * signo]
  }
  return linea.map((p, i) => {
    const antes = i > 0 ? normal(linea[i - 1], p) : null
    const despues = i < linea.length - 1 ? normal(p, linea[i + 1]) : null
    const n = antes && despues ? [antes[0] + despues[0], antes[1] + despues[1]] : (antes ?? despues ?? [0, 0])
    const l = Math.hypot(n[0], n[1]) || 1
    return [p[0] + ((n[0] / l) * metros) / kx, p[1] + ((n[1] / l) * metros) / METROS_LAT]
  })
}

/** Saca unos metros de cada punta. */
export function recortar(linea: Punto[], metros: number): Punto[] {
  const largo = largoDe(linea)
  const saca = Math.min(metros, largo / 4)
  let recorrido = 0
  const medio = linea.filter((p, i) => {
    if (i > 0) recorrido += metrosEntre(linea[i - 1], p)
    return recorrido > saca && recorrido < largo - saca
  })
  return [puntoA(linea, saca), ...medio, puntoA(linea, largo - saca)]
}

export function contiene(contorno: Punto[], [x, y]: Punto): boolean {
  let adentro = false
  for (let i = 0, j = contorno.length - 1; i < contorno.length; j = i++) {
    const [xi, yi] = contorno[i]
    const [xj, yj] = contorno[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro
  }
  return adentro
}

function cajaDe(puntos: Punto[]): Caja {
  const x = puntos.map((p) => p[0])
  const y = puntos.map((p) => p[1])
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }
}

function grilla({ x0, x1, y0, y1 }: Caja, n: number): Punto[] {
  return Array.from({ length: n * n }, (_, i): Punto => [x0 + ((x1 - x0) * ((i % n) + 0.5)) / n, y0 + ((y1 - y0) * (Math.floor(i / n) + 0.5)) / n])
}

export const mismoPunto = (a: Punto, b: Punto) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7

/** Da vuelta los tramos que hagan falta para que cada uno empiece donde termina el anterior. */
function encadenar(lineas: Punto[][]): Punto[][] {
  const [primera] = lineas
  const derecho = encadenarDesde(primera[0], lineas)
  const sigue = (ls: Punto[][]) => ls.every((l, i) => i === 0 || mismoPunto(ls[i - 1][ls[i - 1].length - 1], l[0]))
  if (sigue(derecho) && mismoPunto(derecho[0][0], derecho[derecho.length - 1].at(-1)!)) return derecho
  return encadenarDesde(primera[primera.length - 1], lineas)
}

function encadenarDesde(inicio: Punto, lineas: Punto[][]): Punto[][] {
  let actual = inicio
  return lineas.map((l) => {
    const orientada = mismoPunto(l[0], actual) ? l : [...l].reverse()
    actual = orientada[orientada.length - 1]
    return orientada
  })
}

function pegar(lineas: Punto[][]): Punto[] {
  return lineas.flatMap((l, i) => (i === 0 ? l : l.slice(1)))
}

/** El nombre de la calle que ocupa más largo del lado. */
function nombreDe(ids: number[], tramos: RedCalles['tramos']): string | null {
  const metros = new Map<string, number>()
  for (const i of ids) {
    const { nombre, puntos } = tramos[i]
    if (nombre) metros.set(nombre, (metros.get(nombre) ?? 0) + largoDe(puntos))
  }
  return [...metros].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}
