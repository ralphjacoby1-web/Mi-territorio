import { claveCuadra } from '../avance/avance'
import type { Punto } from '../calles/calles'
import { largoDe, metrosEntre, type Manzana, type RedCalles } from '../calles/manzanas'

/** Un trecho derecho por la misma calle. */
export type Paso = { calle: string | null; metros: number; linea: Punto[]; /** Se camina para llegar a otra parte: no hay cuadras para hacer. */ dePaso: boolean }

/** Una cuadra del camino, para dibujar. */
export type Trecho = {
  linea: Punto[]
  dePaso: boolean
  /** Si se pasa dos veces por esta calle, de qué lado va esta pasada: 1 a la izquierda de quien camina, -1 a la derecha. */
  lado: -1 | 0 | 1
}

/** Una vuelta: el último trecho termina donde empieza el primero. */
export type Recorrido = {
  pasos: Paso[]
  trechos: Trecho[]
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
/** Una pasada por una arista. Si hay dos por la misma, `copia` las distingue. */
type Pasada = { arista: number; copia: number; doble: boolean }
type Andada = Pasada & { de: number; a: number }

/**
 * La vuelta a pie más corta que pasa por todas las cuadras que faltan y termina donde empezó.
 *
 * Es el "problema del cartero": las esquinas donde se junta una cantidad impar de cuadras obligan a
 * repetir, así que se unen de a dos por el camino más corto. Una calle interna se camina una sola vez,
 * aunque tenga cuadras de los dos lados.
 */
export function armarRecorrido(
  manzanas: Manzana[],
  red: RedCalles,
  { hechas, desde }: { hechas: Set<string>; desde: { lat: number; lng: number } | null },
): Recorrido | null {
  const pedidos = new Set<number>()
  for (const m of manzanas) for (const c of m.cuadras) if (!hechas.has(claveCuadra(m, c))) for (const t of c.tramos) pedidos.add(t)
  if (pedidos.size === 0) return null

  const grafo = armarGrafo(red, [...pedidos], desde)
  const deTerritorio = [...new Set([...pedidos].flatMap((t) => [grafo.porTramo.get(t)!.a, grafo.porTramo.get(t)!.b]))]
  const cercano = (nodos: number[], p: Punto) => nodos.reduce((mejor, n) => (metrosEntre(grafo.nodos[n], p) < metrosEntre(grafo.nodos[mejor], p) ? n : mejor))
  let inicio = deTerritorio[0]
  if (desde) {
    const p: Punto = [desde.lng, desde.lat]
    inicio = cercano(deTerritorio, p)
    if (metrosEntre(grafo.nodos[inicio], p) <= LEJOS) inicio = cercano(grafo.nodos.map((_, i) => i), p)
  }

  const usadas = cubrir(grafo, [...pedidos].map((t) => grafo.porTramo.get(t)!.id), inicio)
  return armarPasos(trazar(grafo, red, usadas, inicio), grafo, red, pedidos)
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

/** Las aristas de la vuelta: las pedidas, más las que hay que repetir para volver a `inicio`. Ninguna está más de dos veces. */
function cubrir(grafo: Grafo, pedidas: number[], inicio: number): number[] {
  const { aristas } = grafo
  const veces = new Map<number, number>(pedidas.map((i) => [i, 1]))
  const sumar = (i: number) => veces.set(i, (veces.get(i) ?? 0) + 1)
  const memoria = new Map<number, ReturnType<typeof caminosDesde>>()
  const caminos = (n: number) => {
    let c = memoria.get(n)
    if (!c) memoria.set(n, (c = caminosDesde(grafo, n)))
    return c
  }

  // 1. Unir los grupos de cuadras sueltos (y el inicio) por el camino más corto.
  const nodos = [...new Set([inicio, ...pedidas.flatMap((i) => [aristas[i].a, aristas[i].b])])]
  for (;;) {
    const unidos = alcanzables(grafo, veces, inicio)
    const mios = nodos.filter((n) => unidos.has(n))
    let mejor: { a: number; b: number; metros: number } | null = null
    for (const b of nodos)
      if (!unidos.has(b)) for (const a of mios) if (caminos(a).metros[b] < (mejor?.metros ?? Infinity)) mejor = { a, b, metros: caminos(a).metros[b] }
    if (!mejor) break
    caminos(mejor.a).hasta(mejor.b).forEach(sumar)
  }

  // 2. Las esquinas impares se unen de a dos: así, de cada esquina se sale tantas veces como se llega.
  const grado = new Map<number, number>()
  for (const [i, v] of veces) for (const n of [aristas[i].a, aristas[i].b]) grado.set(n, (grado.get(n) ?? 0) + v)
  const impares = [...grado].filter(([, g]) => g % 2 === 1).map(([n]) => n)
  for (const [a, b] of emparejar(impares, (a, b) => caminos(a).metros[b])) caminos(a).hasta(b).forEach(sumar)

  // 3. Sacar idas y vueltas que sobran: de a dos, para que las esquinas sigan pares.
  const necesarias = new Set(pedidas)
  for (const [i, v] of veces) if (v > 2) veces.set(i, 2 - (v % 2))
  const total = alcanzables(grafo, veces, inicio).size
  for (const [i] of [...veces].filter(([i, v]) => v === 2 && !necesarias.has(i)).sort(([x], [y]) => aristas[y].metros - aristas[x].metros)) {
    veces.set(i, 0)
    const quedan = alcanzables(grafo, veces, inicio)
    // Puede quedar afuera una esquina de paso, pero no una con algo para hacer.
    if (quedan.size < total && nodos.some((n) => !quedan.has(n))) veces.set(i, 2)
  }
  const unidos = alcanzables(grafo, veces, inicio)
  return [...veces].flatMap(([i, v]) => (unidos.has(aristas[i].a) ? Array<number>(v).fill(i) : []))
}

/** Las esquinas a las que se llega desde `inicio` caminando solo por las aristas usadas. */
function alcanzables({ aristas, vecinos }: Grafo, veces: Map<number, number>, inicio: number): Set<number> {
  const vistos = new Set([inicio])
  const pila = [inicio]
  while (pila.length) {
    const n = pila.pop()!
    for (const i of vecinos[n]) {
      if (!veces.get(i)) continue
      const otro = aristas[i].a === n ? aristas[i].b : aristas[i].a
      if (vistos.has(otro)) continue
      vistos.add(otro)
      pila.push(otro)
    }
  }
  return vistos
}

/** Hasta esta cantidad se prueban todas las parejas posibles. */
const PAREJAS_EXACTAS = 20

/** Une una cantidad par de nodos de a dos, con la menor distancia total. */
export function emparejar(nodos: number[], metros: (a: number, b: number) => number): [number, number][] {
  if (nodos.length <= PAREJAS_EXACTAS) return emparejarExacto(nodos, metros)
  // Son muchas: primero los más cercanos, y después se rearma de a varias parejas vecinas mientras mejore.
  const quedan = [...nodos]
  let pares: [number, number][] = []
  while (quedan.length) {
    let mejor: [number, number, number] = [0, 1, Infinity]
    for (let i = 0; i < quedan.length; i++) for (let j = i + 1; j < quedan.length; j++) if (metros(quedan[i], quedan[j]) < mejor[2]) mejor = [i, j, metros(quedan[i], quedan[j])]
    const [i, j] = mejor
    pares.push([quedan[i], quedan[j]])
    quedan.splice(j, 1)
    quedan.splice(i, 1)
  }
  const suma = (ps: [number, number][]) => ps.reduce((s, [a, b]) => s + metros(a, b), 0)
  for (let mejoro = true; mejoro; ) {
    mejoro = false
    for (const n of nodos) {
      const lejos = ([a, b]: [number, number]) => Math.min(metros(n, a), metros(n, b))
      const orden = [...pares].sort((x, y) => lejos(x) - lejos(y))
      const cerca = orden.slice(0, 6)
      const nuevas = emparejarExacto(cerca.flat(), metros)
      if (suma(nuevas) < suma(cerca) - 0.01) {
        pares = [...nuevas, ...orden.slice(6)]
        mejoro = true
      }
    }
  }
  return pares
}

/** La mejor forma de cada subconjunto sale de la de uno con dos nodos menos. */
function emparejarExacto(nodos: number[], metros: (a: number, b: number) => number): [number, number][] {
  const n = nodos.length
  const d = nodos.map((a) => nodos.map((b) => metros(a, b)))
  const mejor = new Float64Array(1 << n).fill(Infinity)
  const pareja = new Int8Array(1 << n)
  mejor[0] = 0
  for (let s = 1; s < 1 << n; s++) {
    const i = 31 - Math.clz32(s)
    for (let j = 0; j < i; j++) {
      if (!(s & (1 << j))) continue
      const m = mejor[s ^ (1 << i) ^ (1 << j)] + d[i][j]
      if (m < mejor[s]) {
        mejor[s] = m
        pareja[s] = j
      }
    }
  }
  const pares: [number, number][] = []
  for (let s = (1 << n) - 1; s > 0; ) {
    const i = 31 - Math.clz32(s)
    pares.push([nodos[i], nodos[pareja[s]]])
    s ^= (1 << i) | (1 << pareja[s])
  }
  return pares
}

// --- En qué orden se camina -------------------------------------------------------------

/** Lo que molesta que el camino se cruce a sí mismo en una esquina, medido en esquinas dobladas. */
const CRUCE = 3
/** Lo que molesta volver sobre los propios pasos. */
const MEDIA_VUELTA = 6

/**
 * Ordena las aristas en una sola vuelta que se pueda seguir mirando las flechas.
 *
 * En cada esquina se decide por dónde se sigue según por dónde se llegó. Se elige lo que cruza menos el
 * propio camino y lo que dobla menos, y después se unen las vueltas sueltas que hayan quedado.
 */
function trazar(grafo: Grafo, red: RedCalles, usadas: number[], inicio: number): Andada[] {
  const { aristas } = grafo
  const pasadas: Pasada[] = usadas.map((arista, k) => ({ arista, copia: usadas.indexOf(arista) === k ? 0 : 1, doble: usadas.indexOf(arista) !== usadas.lastIndexOf(arista) }))

  // Cada pasada tiene dos puntas: 2k en `a` y 2k+1 en `b`.
  const rumbo = (punta: number) => {
    const { puntos } = red.tramos[aristas[pasadas[punta >> 1].arista].tramo]
    const [p, q] = punta % 2 === 0 ? [puntos[0], puntos[1]] : [puntos[puntos.length - 1], puntos[puntos.length - 2]]
    return Math.atan2(q[1] - p[1], (q[0] - p[0]) * 0.8)
  }
  const puntas = new Map<number, number[]>()
  pasadas.forEach(({ arista }, k) => {
    for (const [n, punta] of [[aristas[arista].a, 2 * k], [aristas[arista].b, 2 * k + 1]]) puntas.set(n, [...(puntas.get(n) ?? []), punta])
  })
  // En ronda alrededor de la esquina. Las dos pasadas de una misma calle van a la par: vistas desde la otra punta, al revés.
  for (const ps of puntas.values()) ps.sort((x, y) => rumbo(x) - rumbo(y) || (pasadas[x >> 1].copia - pasadas[y >> 1].copia) * (x % 2 === 0 ? 1 : -1))

  const costo = (ps: number[], parejas: [number, number][]) => {
    let total = 0
    parejas.forEach(([i, j], k) => {
      const [x, y] = [ps[i], ps[j]]
      const giro = rumbo(x) + Math.PI - rumbo(y)
      total += pasadas[x >> 1].arista === pasadas[y >> 1].arista ? MEDIA_VUELTA : Math.abs(Math.atan2(Math.sin(giro), Math.cos(giro))) / (Math.PI / 2)
      // Se cruzan si, en la ronda, una sola punta de la otra pareja cae entre las dos de esta.
      const entre = (x: number) => x > Math.min(i, j) && x < Math.max(i, j)
      for (const [p, q] of parejas.slice(k + 1)) if (entre(p) !== entre(q)) total += CRUCE
    })
    return total
  }
  const sigue = new Int32Array(pasadas.length * 2)
  const unir = (ps: number[], parejas: [number, number][]) => {
    for (const [i, j] of parejas) {
      sigue[ps[i]] = ps[j]
      sigue[ps[j]] = ps[i]
    }
  }
  const esquinas = [...puntas.values()].map((ps) => {
    const opciones = todasLasParejas(ps.map((_, i) => i))
      .map((parejas) => ({ parejas, costo: costo(ps, parejas) }))
      .sort((x, y) => x.costo - y.costo)
    unir(ps, opciones[0].parejas)
    return { ps, opciones, elegida: 0 }
  })
  const vueltas = () => {
    const vista = new Uint8Array(sigue.length)
    let cuantas = 0
    for (let p = 0; p < vista.length; p++) {
      if (vista[p]) continue
      cuantas++
      for (let x = p; !vista[x]; x = sigue[x ^ 1]) vista[x] = vista[x ^ 1] = 1
    }
    return cuantas
  }
  // Mientras haya más de una vuelta, el cambio más barato que junte dos; después, cualquiera que mejore.
  for (let cuantas = vueltas(); ; ) {
    let mejor: { esquina: number; opcion: number; suma: number; cuantas: number } | null = null
    esquinas.forEach(({ ps, opciones, elegida }, esquina) => {
      opciones.forEach((o, opcion) => {
        const suma = o.costo - opciones[elegida].costo
        if (opcion === elegida || suma >= (mejor?.suma ?? (cuantas > 1 ? Infinity : -0.01))) return
        unir(ps, o.parejas)
        const quedan = vueltas()
        if (quedan < cuantas || (cuantas === 1 && quedan === 1)) mejor = { esquina, opcion, suma, cuantas: quedan }
      })
      unir(ps, opciones[elegida].parejas)
    })
    if (!mejor) break
    const { esquina, opcion, cuantas: quedan } = mejor as { esquina: number; opcion: number; cuantas: number }
    esquinas[esquina].elegida = opcion
    unir(esquinas[esquina].ps, esquinas[esquina].opciones[opcion].parejas)
    cuantas = quedan
  }

  const camino: Andada[] = []
  let punta = puntas.get(inicio)![0]
  do {
    const p = pasadas[punta >> 1]
    const { a, b } = aristas[p.arista]
    camino.push({ ...p, ...(punta % 2 === 0 ? { de: a, a: b } : { de: b, a }) })
    punta = sigue[punta ^ 1]
  } while (camino.length < pasadas.length)
  return camino
}

/** Todas las formas de agrupar de a dos una cantidad par. */
function todasLasParejas(xs: number[]): [number, number][][] {
  if (xs.length === 0) return [[]]
  const [x, ...resto] = xs
  return resto.flatMap((y) => todasLasParejas(resto.filter((z) => z !== y)).map((ps): [number, number][] => [[x, y], ...ps]))
}

/** Junta los tramos seguidos por la misma calle. */
function armarPasos(camino: Andada[], grafo: Grafo, red: RedCalles, pedidos: Set<number>): Recorrido {
  const pasos: Paso[] = []
  const trechos: Trecho[] = []
  const pasados = new Set<number>()
  let anterior = -1
  for (const { arista, copia, doble, de } of camino) {
    const { tramo, metros, a } = grafo.aristas[arista]
    const { nombre, puntos } = red.tramos[tramo]
    const linea = a === de ? puntos : [...puntos].reverse()
    const dePaso = !pedidos.has(tramo) || pasados.has(tramo)
    pasados.add(tramo)
    trechos.push({ linea, dePaso, lado: !doble ? 0 : (copia === 1) === (a === de) ? 1 : -1 })
    const ultimo = pasos[pasos.length - 1]
    const vuelve = tramo === anterior
    if (ultimo && ultimo.calle === nombre && ultimo.dePaso === dePaso && !vuelve && (nombre || seguido(ultimo.linea, linea))) {
      ultimo.linea = [...ultimo.linea, ...linea.slice(1)]
      ultimo.metros += metros
    } else pasos.push({ calle: nombre, metros, linea: [...linea], dePaso })
    anterior = tramo
  }
  const sumar = (ps: Paso[]) => ps.reduce((s, p) => s + p.metros, 0)
  return { pasos, trechos, metros: sumar(pasos), metrosDePaso: sumar(pasos.filter((p) => p.dePaso)) }
}

function seguido(a: Punto[], b: Punto[]): boolean {
  const r = (p: Punto, q: Punto) => Math.atan2(q[1] - p[1], (q[0] - p[0]) * 0.8)
  const giro = r(b[0], b[1]) - r(a[a.length - 2], a[a.length - 1])
  return Math.abs(Math.atan2(Math.sin(giro), Math.cos(giro))) < Math.PI / 4
}
