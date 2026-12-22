import type { Trecho } from './recorrido'

/** Un punto en la pantalla, en píxeles, con la `y` para abajo. */
export type Pixel = { x: number; y: number }

export type Dibujo = {
  lineas: { puntos: Pixel[]; dePaso: boolean }[]
  /** Hacia dónde se camina: cada una es el contorno de la flecha. */
  flechas: Pixel[][]
}

/** Lo que se abre de la calle cada pasada, si se pasa dos veces. */
const SEPARACION = 5
/** Lo que se redondea cada esquina: así se ve por dónde sigue el camino, aunque pase otra vez por ahí. */
const ESQUINA = 15
/** Entre una flecha y la siguiente de la misma cuadra. */
const ENTRE_FLECHAS = 110
/** Con menos camino que esto desde la anterior, no hace falta otra. */
const FLECHAS_JUNTAS = 34

/** El camino como una sola línea con flechas, para la escala que tiene el mapa. `tamano` achica todo cuando se mira de lejos. */
export function dibujar(trechos: Trecho[], aPixel: (p: Trecho['linea'][number]) => Pixel, tamano = 1): Dibujo {
  const rectos = trechos.map(({ linea, dePaso, lado }) => {
    const puntos = abrir(sinRepetir(linea.map(aPixel)), lado * SEPARACION * tamano)
    const largo = largoDe(puntos)
    const saca = Math.min(ESQUINA * tamano, largo * 0.35)
    return { puntos: entre(puntos, saca, largo - saca), dePaso, lado, largo, saca }
  })

  const lineas: Dibujo['lineas'] = []
  const flechas: Pixel[][] = []
  let desdeUltima = Infinity
  rectos.forEach((r, i) => {
    const sigue = rectos[(i + 1) % rectos.length]
    const puntos = [...r.puntos, ...doblar(r.puntos, sigue.puntos, Math.max(r.saca, sigue.saca))]
    const ultima = lineas[lineas.length - 1]
    if (ultima?.dePaso === r.dePaso) ultima.puntos.push(...puntos)
    else lineas.push({ puntos: ultima ? [ultima.puntos[ultima.puntos.length - 1], ...puntos] : puntos, dePaso: r.dePaso })

    desdeUltima += r.largo
    if (desdeUltima < FLECHAS_JUNTAS * tamano) return
    desdeUltima = 0
    const cuantas = Math.max(1, Math.round(r.largo / ENTRE_FLECHAS))
    const largo = largoDe(r.puntos)
    // Donde se pasa dos veces, las flechas de una y otra pasada no quedan a la par.
    const corrida = r.lado === 0 ? 0.5 : r.lado === 1 ? 0.3 : 0.7
    for (let k = 0; k < cuantas; k++) flechas.push(flecha(r.puntos, ((k + corrida) / cuantas) * largo, tamano))
  })
  return { lineas, flechas }
}

/** La curva de una esquina: desde donde termina una cuadra hasta donde empieza la otra. */
function doblar(antes: Pixel[], despues: Pixel[], radio: number): Pixel[] {
  const [p, q] = [antes[antes.length - 1], despues[0]]
  const u = direccion(antes[antes.length - 2], p)
  const v = direccion(q, despues[1])
  const cruz = u.x * v.y - u.y * v.x
  const derecho = u.x * v.x + u.y * v.y
  let [c, d] = [p, q]
  if (derecho < -0.8) {
    // Media vuelta: hay que abrirse para que se vea.
    c = { x: p.x + u.x * radio * 1.3, y: p.y + u.y * radio * 1.3 }
    d = { x: q.x - v.x * radio * 1.3, y: q.y - v.y * radio * 1.3 }
  } else if (Math.abs(cruz) > 0.3) {
    const t = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / cruz
    const vertice = { x: p.x + u.x * t, y: p.y + u.y * t }
    const hacia = (x: Pixel) => ({ x: x.x + ((vertice.x - x.x) * 2) / 3, y: x.y + ((vertice.y - x.y) * 2) / 3 })
    if (t > 0 && t < radio * 4) [c, d] = [hacia(p), hacia(q)]
  }
  return Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    const [a0, a1, a2, a3] = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]
    return { x: a0 * p.x + a1 * c.x + a2 * d.x + a3 * q.x, y: a0 * p.y + a1 * c.y + a2 * d.y + a3 * q.y }
  })
}

function flecha(puntos: Pixel[], metros: number, tamano: number): Pixel[] {
  const [a] = entre(puntos, metros - 4, metros)
  const b = entre(puntos, metros, metros + 4)[1]
  const u = direccion(a, b)
  const centro = entre(puntos, metros, metros + 1)[0]
  // Punta, ala, muesca y ala.
  return [[9, 0], [-7, 7.5], [-3.5, 0], [-7, -7.5]].map((xs) => xs.map((x) => x * tamano)).map(([largo, ancho]) => ({ x: centro.x + u.x * largo - u.y * ancho, y: centro.y + u.y * largo + u.x * ancho }))
}

function direccion(a: Pixel, b: Pixel): Pixel {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }
}

const largoDe = (ps: Pixel[]) => ps.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - ps[i].x, p.y - ps[i].y), 0)

const sinRepetir = (ps: Pixel[]) => {
  const distintos = ps.filter((p, i) => i === 0 || Math.hypot(p.x - ps[i - 1].x, p.y - ps[i - 1].y) > 0.01)
  return distintos.length > 1 ? distintos : [ps[0], { x: ps[0].x + 0.01, y: ps[0].y }]
}

/** Corre la línea hacia la izquierda de quien camina. */
function abrir(ps: Pixel[], cuanto: number): Pixel[] {
  if (cuanto === 0) return ps
  return ps.map((p, i) => {
    const u = direccion(ps[Math.max(0, i - 1)], ps[Math.min(ps.length - 1, i + 1)])
    return { x: p.x + u.y * cuanto, y: p.y - u.x * cuanto }
  })
}

/** La parte de la línea que va de una distancia a otra. */
function entre(ps: Pixel[], desde: number, hasta: number): Pixel[] {
  const en = (d: number) => {
    let falta = Math.max(0, d)
    for (let i = 1; i < ps.length; i++) {
      const l = Math.hypot(ps[i].x - ps[i - 1].x, ps[i].y - ps[i - 1].y)
      if (falta <= l) return { x: ps[i - 1].x + ((ps[i].x - ps[i - 1].x) * falta) / (l || 1), y: ps[i - 1].y + ((ps[i].y - ps[i - 1].y) * falta) / (l || 1) }
      falta -= l
    }
    return ps[ps.length - 1]
  }
  let camino = 0
  const medio = ps.filter((p, i) => {
    if (i > 0) camino += Math.hypot(p.x - ps[i - 1].x, p.y - ps[i - 1].y)
    return camino > desde && camino < hasta
  })
  return [en(desde), ...medio, en(hasta)]
}
