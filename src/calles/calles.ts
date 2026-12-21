import type { Polygon } from 'geojson'

export type Punto = [number, number]

export type Calles = {
  /** Tramos de calle con nombre: puntos [lng, lat]. */
  tramos: { nombre: string; puntos: Punto[] }[]
  esquinas: { a: string; b: string; lat: number; lng: number }[]
}

/** Así viene el archivo de public/datos: nombres por índice y coordenadas multiplicadas por 100.000. */
export type ArchivoCalles = { nombres: string[]; calles: [number, number[]][]; esquinas: [number, number, number, number][] }

export type Esquina = { nombre: string; lat: number; lng: number }

let pedido: Promise<Calles> | null = null

/** Las calles de la zona (OpenStreetMap, vía Overture Maps). Se piden una sola vez. */
export function cargarCalles(): Promise<Calles> {
  pedido ??= fetch('/datos/calles-norte-pinamar.json')
    .then((r) => {
      if (!r.ok) throw new Error('No se pudieron cargar las calles.')
      return r.json() as Promise<ArchivoCalles>
    })
    .then(leerCalles)
    .catch((err: unknown) => {
      pedido = null
      throw err
    })
  return pedido
}

export function leerCalles(archivo: ArchivoCalles): Calles {
  const grados = (n: number) => n / 1e5
  return {
    tramos: archivo.calles.map(([nombre, c]) => ({
      nombre: archivo.nombres[nombre],
      puntos: Array.from({ length: c.length / 2 }, (_, i): Punto => [grados(c[i * 2]), grados(c[i * 2 + 1])]),
    })),
    esquinas: archivo.esquinas.map(([a, b, lng, lat]) => ({ a: archivo.nombres[a], b: archivo.nombres[b], lng: grados(lng), lat: grados(lat) })),
  }
}

const METROS_LAT = 111_000
const metrosLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180)

/** Hasta esta distancia del límite, una calle cuenta como borde (el límite va por el eje de la calle). */
const MARGEN_BORDE = 12
/** Menos metros que estos no alcanzan para nombrar la calle: es solo un cruce. */
const MINIMO_DENTRO = 40
const MINIMO_BORDE = 45
const PASO = 8

/** Las calles que rodean un territorio y las que tiene adentro. */
export function callesDeTerritorio(limite: Polygon, { tramos }: Calles): { borde: string[]; dentro: string[] } {
  const zona = prepararZona(limite)
  const metros = new Map<string, { borde: number; dentro: number }>()
  for (const { nombre, puntos } of tramos) {
    const enMetros = puntos.map(zona.aMetros)
    if (!zona.cerca(enMetros, MARGEN_BORDE)) continue
    const suma = metros.get(nombre) ?? { borde: 0, dentro: 0 }
    for (let i = 1; i < enMetros.length; i++) {
      const [p, q] = [enMetros[i - 1], enMetros[i]]
      const largo = Math.hypot(q[0] - p[0], q[1] - p[1])
      const pasos = Math.max(1, Math.ceil(largo / PASO))
      for (let k = 0; k < pasos; k++) {
        const f = (k + 0.5) / pasos
        const punto: Punto = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]
        if (zona.distanciaAlLimite(punto) <= MARGEN_BORDE) suma.borde += largo / pasos
        else if (zona.contiene(punto)) suma.dentro += largo / pasos
      }
    }
    metros.set(nombre, suma)
  }
  const nombres = [...metros].sort(([a], [b]) => a.localeCompare(b, 'es'))
  const dentro = nombres.filter(([, m]) => m.dentro > MINIMO_DENTRO).map(([n]) => n)
  const borde = nombres.filter(([n, m]) => m.borde > MINIMO_BORDE && !dentro.includes(n)).map(([n]) => n)
  return { borde, dentro }
}

/**
 * Esquinas recomendadas para encontrarse: las que están en los territorios elegidos (o a menos de
 * una cuadra), primero las que quedan más cerca de todos y, a igual distancia, las de avenidas.
 */
export function esquinasRecomendadas(limites: Polygon[], { esquinas }: Calles, cuantas = 12): Esquina[] {
  if (limites.length === 0) return []
  const zonas = limites.map(prepararZona)
  return esquinas
    .map((e) => {
      const distancias = zonas.map((z) => {
        const p = z.aMetros([e.lng, e.lat])
        return z.contiene(p) ? 0 : z.distanciaAlLimite(p)
      })
      const avenida = /^avenida/i.test(e.a) || /^avenida/i.test(e.b)
      return { e, minima: Math.min(...distancias), puntaje: distancias.reduce((s, d) => s + Math.max(0, d - MARGEN_BORDE), 0) - (avenida ? 20 : 0) }
    })
    .filter((x) => x.minima <= 90)
    .sort((x, y) => x.puntaje - y.puntaje)
    .slice(0, cuantas)
    .map(({ e }) => ({ nombre: `${enEsquina(e.a)} y ${enEsquina(e.b)}`, lat: e.lat, lng: e.lng }))
}

export function calleCorta(nombre: string): string {
  return nombre.replace(/^Avenida (Arquitecto Jorge |Enrique )?/i, 'Av. ').replace(/^Boulevard /i, 'Bv. ')
}

/** En una esquina se dice "Totoras y Medusas", no "De las Totoras y De las Medusas". */
function enEsquina(nombre: string): string {
  return calleCorta(nombre).replace(/^(de las|de los|de la|del|de) /i, '')
}

/** Pasa el límite a metros para medir distancias y saber qué queda adentro. */
export function prepararZona(limite: Polygon) {
  const [lng0, lat0] = limite.coordinates[0][0]
  const kx = metrosLng(lat0)
  const aMetros = (p: number[]): Punto => [(p[0] - lng0) * kx, (p[1] - lat0) * METROS_LAT]
  const anillos = limite.coordinates.map((a) => a.map(aMetros))
  const xs = anillos[0].map((p) => p[0])
  const ys = anillos[0].map((p) => p[1])
  const caja = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }

  return {
    aMetros,
    cerca(puntos: Punto[], margen: number) {
      const px = puntos.map((p) => p[0])
      const py = puntos.map((p) => p[1])
      return (
        Math.max(...px) >= caja.x0 - margen &&
        Math.min(...px) <= caja.x1 + margen &&
        Math.max(...py) >= caja.y0 - margen &&
        Math.min(...py) <= caja.y1 + margen
      )
    },
    contiene([x, y]: Punto) {
      let adentro = false
      for (const anillo of anillos)
        for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
          const [xi, yi] = anillo[i]
          const [xj, yj] = anillo[j]
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro
        }
      return adentro
    },
    distanciaAlLimite([x, y]: Punto) {
      let minima = Infinity
      for (const anillo of anillos)
        for (let i = 1; i < anillo.length; i++) {
          const [ax, ay] = anillo[i - 1]
          const dx = anillo[i][0] - ax
          const dy = anillo[i][1] - ay
          const largo2 = dx * dx + dy * dy
          const f = largo2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / largo2))
          minima = Math.min(minima, Math.hypot(x - ax - f * dx, y - ay - f * dy))
        }
      return minima
    },
  }
}
