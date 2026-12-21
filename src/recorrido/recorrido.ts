import { claveCuadra } from '../avance/avance'
import type { Punto } from '../calles/calles'
import { largoDe, metrosEntre, type Manzana, type RedCalles } from '../calles/manzanas'

/** Un trecho derecho por la misma calle. */
export type Paso = { calle: string | null; metros: number; linea: Punto[]; /** Se camina para llegar a otra parte: no hay cuadras para hacer. */ dePaso: boolean }

export type Recorrido = {
  pasos: Paso[]
  metros: number
  /** Metros que se repiten o se caminan solo para llegar. */
  metrosDePaso: number
}

/** A paso tranquilo. */
const METROS_POR_MINUTO = 70
/** Si el lugar de encuentro queda más lejos que esto, no se llega a pie: el recorrido arranca en el territorio. */
const LEJOS = 1000

export const minutosDe = (metros: number) => Math.max(1, Math.round(metros / METROS_POR_MINUTO))

type Arista = { a: number; b: number; metros: number; tramo: number }
type Salto = { a: number; b: number; metros: number; aristas: number[] }

/**
 * Un recorrido a pie que pasa por todas las cuadras que faltan y repite lo menos posible.
 *
 * Es el "problema del cartero": las esquinas donde se junta una cantidad impar de cuadras obligan a
 * repetir, así que se unen de a dos por el camino más corto. Una calle interna se camina una sola vez,
 * aunque tenga cuadras de los dos lados.
 *
 * `primero`: las cuadras que faltaron la vez anterior; se hacen todas antes de seguir con el resto.
 */
export function armarRecorrido(
  manzanas: Manzana[],
  red: RedCalles,
  { hechas, primero, desde }: { hechas: Set<string>; primero?: Set<string>; desde: { lat: number; lng: number } | null },
): Recorrido | null {
  const urgentes = new Set<number>()
  const resto = new Set<number>()
  for (const m of manzanas)
    for (const c of m.cuadras) {
      const clave = claveCuadra(m, c)
      if (hechas.has(clave)) continue
      for (const t of c.tramos) (primero?.has(clave) ? urgentes : resto).add(t)
    }
  for (const t of urgentes) resto.delete(t)
  if (urgentes.size + resto.size === 0) return null

  const grafo = armarGrafo(red, [...urgentes, ...resto], desde)
  const inicio: Punto | null = desde && [desde.lng, desde.lat]
  const deTerritorio = [...new Set([...urgentes, ...resto].flatMap((t) => [grafo.porTramo.get(t)!.a, grafo.porTramo.get(t)!.b]))]
  const cercano = (nodos: number[], p: Punto) => nodos.reduce((mejor, n) => (metrosEntre(grafo.nodos[n], p) < metrosEntre(grafo.nodos[mejor], p) ? n : mejor))
  let actual = deTerritorio[0]
  if (inicio) {
    actual = cercano(deTerritorio, inicio)
    if (metrosEntre(grafo.nodos[actual], inicio) <= LEJOS) actual = cercano(grafo.nodos.map((_, i) => i), inicio)
  }

  const camino: { arista: number; de: number; a: number }[] = []
  for (const parte of [urgentes, resto]) {
    if (parte.size === 0) continue
    const trecho = cubrir(grafo, [...parte].map((t) => grafo.porTramo.get(t)!.id), actual)
    camino.push(...trecho)
    actual = trecho[trecho.length - 1].a
  }
  return armarPasos(camino, grafo, red, new Set([...urgentes, ...resto]))
}

// --- La red de calles como grafo ------------------------------------------------------

type Grafo = {
  nodos: Punto[]
  aristas: Arista[]
  vecinos: number[][]
  porTramo: Map<number, Arista & { id: number }>
}

function armarGrafo(red: RedCalles, necesarios: number[], desde: { lat: number; lng: number } | null): Grafo {
  // Alcanza con la zona de alrededor.
  const puntos = necesarios.flatMap((t) => red.tramos[t].puntos)
  const margen = 0.005
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const [x, y] of puntos) [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)]
  if (desde && desde.lng > x0 - 0.015 && desde.lng < x1 + 0.015 && desde.lat > y0 - 0.015 && desde.lat < y1 + 0.015)
    [x0, x1, y0, y1] = [Math.min(x0, desde.lng), Math.max(x1, desde.lng), Math.min(y0, desde.lat), Math.max(y1, desde.lat)]
  const cerca = ([x, y]: Punto) => x > x0 - margen && x < x1 + margen && y > y0 - margen && y < y1 + margen

  const nodos: Punto[] = []
  const indice = new Map<string, number>()
  const nodo = (p: Punto) => {
    const clave = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`
    let i = indice.get(clave)
    if (i == null) {
      i = nodos.length
      indice.set(clave, i)
      nodos.push(p)
    }
    return i
  }
  const todas: Arista[] = []
  red.tramos.forEach(({ puntos: ps }, tramo) => {
    if (cerca(ps[0]) || cerca(ps[ps.length - 1])) todas.push({ a: nodo(ps[0]), b: nodo(ps[ps.length - 1]), metros: largoDe(ps), tramo })
  })

  // Solo lo que está unido con el territorio: una calle suelta no sirve para llegar.
  const vecinosDe = (aristas: Arista[]) => {
    const v: number[][] = nodos.map(() => [])
    aristas.forEach(({ a, b }, i) => {
      v[a].push(i)
      if (a !== b) v[b].push(i)
    })
    return v
  }
  const vecinosTodas = vecinosDe(todas)
  const requeridos = new Set(necesarios)
  const alcanzados = new Set<number>()
  const pila = todas.filter((e) => requeridos.has(e.tramo)).map((e) => e.a)
  while (pila.length) {
    const n = pila.pop()!
    if (alcanzados.has(n)) continue
    alcanzados.add(n)
    for (const i of vecinosTodas[n]) pila.push(todas[i].a === n ? todas[i].b : todas[i].a)
  }
  const nuevos = new Map([...alcanzados].map((viejo, i) => [viejo, i]))
  const aristas = todas.filter((e) => alcanzados.has(e.a)).map((e) => ({ ...e, a: nuevos.get(e.a)!, b: nuevos.get(e.b)! }))
  const nodosUnidos = [...alcanzados].map((n) => nodos[n])
  const vecinos: number[][] = nodosUnidos.map(() => [])
  aristas.forEach(({ a, b }, i) => {
    vecinos[a].push(i)
    if (a !== b) vecinos[b].push(i)
  })
  return { nodos: nodosUnidos, aristas, vecinos, porTramo: new Map(aristas.map((e, id) => [e.tramo, { ...e, id }])) }
}

/** Distancias desde un nodo a todos, con la arista por la que se llega (Dijkstra). */
function caminosDesde({ aristas, vecinos, nodos }: Grafo, origen: number) {
  const metros = new Float64Array(nodos.length).fill(Infinity)
  const llega = new Int32Array(nodos.length).fill(-1)
  metros[origen] = 0
  const monton: [number, number][] = [[0, origen]]
  while (monton.length) {
    const [d, n] = sacar(monton)
    if (d > metros[n]) continue
    for (const i of vecinos[n]) {
      const e = aristas[i]
      const otro = e.a === n ? e.b : e.a
      if (d + e.metros < metros[otro]) {
        metros[otro] = d + e.metros
        llega[otro] = i
        poner(monton, [metros[otro], otro])
      }
    }
  }
  return {
    metros,
    /** Las aristas del camino hasta ese nodo. */
    hasta(n: number) {
      const camino: number[] = []
      for (let x = n; llega[x] >= 0; ) {
        camino.push(llega[x])
        x = aristas[llega[x]].a === x ? aristas[llega[x]].b : aristas[llega[x]].a
      }
      return camino
    },
  }
}

function poner(m: [number, number][], x: [number, number]) {
  let i = m.push(x) - 1
  while (i > 0) {
    const p = (i - 1) >> 1
    if (m[p][0] <= x[0]) break
    m[i] = m[p]
    i = p
  }
  m[i] = x
}

function sacar(m: [number, number][]): [number, number] {
  const primero = m[0]
  const x = m.pop()!
  if (m.length) {
    let i = 0
    for (;;) {
      let h = 2 * i + 1
      if (h >= m.length) break
      if (h + 1 < m.length && m[h + 1][0] < m[h][0]) h++
      if (m[h][0] >= x[0]) break
      m[i] = m[h]
      i = h
    }
    m[i] = x
  }
  return primero
}

// --- El recorrido -----------------------------------------------------------------------

/** Pasa por todas las aristas pedidas, saliendo de `inicio` y terminando donde convenga. */
function cubrir(grafo: Grafo, pedidas: number[], inicio: number): { arista: number; de: number; a: number }[] {
  const { aristas } = grafo
  const usadas = [...pedidas]

  // 1. Unir los grupos de cuadras sueltos (y el inicio) por el camino más corto.
  const grupo = new Map<number, number>()
  const raiz = (n: number): number => {
    let r = n
    while ((grupo.get(r) ?? r) !== r) r = grupo.get(r)!
    grupo.set(n, r)
    return r
  }
  const juntar = (i: number) => grupo.set(raiz(aristas[i].a), raiz(aristas[i].b))
  pedidas.forEach(juntar)
  const nodos = [...new Set([inicio, ...pedidas.flatMap((i) => [aristas[i].a, aristas[i].b])])]
  const memoria = new Map<number, ReturnType<typeof caminosDesde>>()
  const caminos = (n: number) => {
    let c = memoria.get(n)
    if (!c) memoria.set(n, (c = caminosDesde(grafo, n)))
    return c
  }
  for (;;) {
    const mios = nodos.filter((n) => raiz(n) === raiz(inicio))
    if (mios.length === nodos.length) break
    let mejor: Salto | null = null
    for (const a of mios)
      for (const b of nodos)
        if (raiz(b) !== raiz(inicio) && caminos(a).metros[b] < (mejor?.metros ?? Infinity)) mejor = { a, b, metros: caminos(a).metros[b], aristas: [] }
    if (!mejor) break
    for (const i of caminos(mejor.a).hasta(mejor.b)) {
      usadas.push(i)
      juntar(i)
    }
  }

  // 2. Las esquinas impares se unen de a dos. Queda una libre: ahí termina el recorrido.
  const grado = new Map<number, number>([[inicio, 1]])
  for (const i of usadas) for (const n of [aristas[i].a, aristas[i].b]) grado.set(n, (grado.get(n) ?? 0) + 1)
  const impares = [...grado].filter(([, g]) => g % 2 === 1).map(([n]) => n)
  for (const [a, b] of emparejar(impares, (a, b) => caminos(a).metros[b])) usadas.push(...caminos(a).hasta(b))

  return trazar(grafo, usadas, inicio)
}

/** Une nodos de a dos con la menor distancia total, dejando uno solo. Son siempre una cantidad impar. */
function emparejar(nodos: number[], metros: (a: number, b: number) => number): [number, number][] {
  const LIBRE = -1
  const d = (a: number, b: number) => (a === LIBRE || b === LIBRE ? 0 : metros(a, b))
  const quedan = [...nodos, LIBRE]
  const pares: [number, number][] = []
  // Primero los más cercanos, y después se mejora cambiando parejas de a dos.
  while (quedan.length > 1) {
    let mejor: [number, number, number] = [0, 1, Infinity]
    for (let i = 0; i < quedan.length; i++)
      for (let j = i + 1; j < quedan.length; j++) {
        // El libre se elige al final: si no, se lo queda cualquiera.
        const m = quedan.length > 2 && (quedan[i] === LIBRE || quedan[j] === LIBRE) ? Infinity : d(quedan[i], quedan[j])
        if (m < mejor[2]) mejor = [i, j, m]
      }
    const [i, j] = mejor
    pares.push([quedan[i], quedan[j]])
    quedan.splice(j, 1)
    quedan.splice(i, 1)
  }
  for (let mejoro = true; mejoro; ) {
    mejoro = false
    for (let i = 0; i < pares.length; i++)
      for (let j = i + 1; j < pares.length; j++) {
        const [a, b] = pares[i]
        const [c, e] = pares[j]
        const ahora = d(a, b) + d(c, e)
        for (const [p, q] of [
          [[a, c], [b, e]],
          [[a, e], [b, c]],
        ] as [number, number][][])
          if (d(...p) + d(...q) < ahora - 0.5) {
            pares[i] = p
            pares[j] = q
            mejoro = true
            break
          }
        if (mejoro) break
      }
  }
  return pares.filter(([a, b]) => a !== LIBRE && b !== LIBRE)
}

/** Recorre todas las aristas una vez cada una (Hierholzer), prefiriendo seguir derecho. */
function trazar({ aristas, nodos }: Grafo, usadas: number[], inicio: number): { arista: number; de: number; a: number }[] {
  const libres = new Map<number, number[]>()
  usadas.forEach((i, k) => {
    for (const n of new Set([aristas[i].a, aristas[i].b])) libres.set(n, [...(libres.get(n) ?? []), k])
  })
  const hecha = new Set<number>()
  const rumbo = (de: number, a: number) => Math.atan2(nodos[a][1] - nodos[de][1], (nodos[a][0] - nodos[de][0]) * 0.8)
  const pila: { n: number; por: number; de: number }[] = [{ n: inicio, por: -1, de: -1 }]
  const camino: { arista: number; de: number; a: number }[] = []
  while (pila.length) {
    const { n, por, de } = pila[pila.length - 1]
    const opciones = (libres.get(n) ?? []).filter((k) => !hecha.has(k))
    if (opciones.length === 0) {
      pila.pop()
      if (por >= 0) camino.push({ arista: usadas[por], de, a: n })
      continue
    }
    const giro = (k: number) => {
      if (de < 0) return 0
      const e = aristas[usadas[k]]
      const otro = e.a === n ? e.b : e.a
      return otro === de ? 10 : Math.abs(Math.atan2(Math.sin(rumbo(n, otro) - rumbo(de, n)), Math.cos(rumbo(n, otro) - rumbo(de, n))))
    }
    const k = opciones.reduce((m, x) => (giro(x) < giro(m) ? x : m))
    hecha.add(k)
    const e = aristas[usadas[k]]
    pila.push({ n: e.a === n ? e.b : e.a, por: k, de: n })
  }
  return camino.reverse()
}

/** Junta los tramos seguidos por la misma calle. */
function armarPasos(camino: { arista: number; de: number; a: number }[], grafo: Grafo, red: RedCalles, pedidos: Set<number>): Recorrido {
  const pasos: Paso[] = []
  const pasados = new Set<number>()
  let anterior = -1
  for (const { arista, de } of camino) {
    const { tramo, metros, a } = grafo.aristas[arista]
    const { nombre, puntos } = red.tramos[tramo]
    const linea = a === de ? puntos : [...puntos].reverse()
    const dePaso = !pedidos.has(tramo) || pasados.has(tramo)
    pasados.add(tramo)
    const ultimo = pasos[pasos.length - 1]
    const vuelve = tramo === anterior
    if (ultimo && ultimo.calle === nombre && ultimo.dePaso === dePaso && !vuelve && (nombre || seguido(ultimo.linea, linea))) {
      ultimo.linea = [...ultimo.linea, ...linea.slice(1)]
      ultimo.metros += metros
    } else pasos.push({ calle: nombre, metros, linea: [...linea], dePaso })
    anterior = tramo
  }
  const sumar = (ps: Paso[]) => ps.reduce((s, p) => s + p.metros, 0)
  return { pasos, metros: sumar(pasos), metrosDePaso: sumar(pasos.filter((p) => p.dePaso)) }
}

function seguido(a: Punto[], b: Punto[]): boolean {
  const r = (p: Punto, q: Punto) => Math.atan2(q[1] - p[1], (q[0] - p[0]) * 0.8)
  const giro = r(b[0], b[1]) - r(a[a.length - 2], a[a.length - 1])
  return Math.abs(Math.atan2(Math.sin(giro), Math.cos(giro))) < Math.PI / 4
}
