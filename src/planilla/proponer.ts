import { esquinasRecomendadas, type Calles } from '../calles/calles'
import { usoReciente, type Uso } from '../historial/historial'
import { METROS_AL_LADO, metrosEntreFiguras, type Punto } from '../mapa/cercania'
import type { Territorio } from '../mapa/territorios'
import { diasEntre, horaCorta, type Lugar, type Persona, type Salida } from '../salidas/salidas'
import { diaDe, type FilaSemana, type Propuesto } from './planilla'

/** Lo que hace falta para proponer una semana. */
export type Contexto = {
  territorios: Territorio[]
  lugares: Lugar[]
  /** Para proponer una esquina. Sin las calles, solo los lugares guardados. */
  calles: Calles | null
  conductores: Persona[]
  /** Las salidas de las semanas de alrededor. */
  cercanas: Salida[]
  /** Los usos de esas salidas, sin las de esta misma semana. */
  usos: Uso[]
  /** Los que no se pueden usar: los personales. */
  bloqueados: ReadonlySet<number>
}

/** Los que no tienen ningún registro esperan como si hiciera un año. */
const SIN_REGISTRO = 365
/** Si no hay otro pegado, hasta cuánto se puede caminar para sumar uno. */
const METROS_CERCA = 300
/** Si no se sabe cuántos lleva ese horario. */
const CUANTOS = 2
const MAXIMO = 6
/** Un lugar guardado a esta distancia de los territorios va antes que una esquina nueva. */
const METROS_LUGAR = 300
/** Y si no hay ninguna esquina, hasta acá. */
const METROS_LUGAR_LEJOS = 1500

const figura = (t: Territorio) => t.limite.coordinates[0] as Punto[]
const espera = (t: Territorio, fecha: string) => (t.ultima_vez ? Math.min(diasEntre(t.ultima_vez, fecha), SIN_REGISTRO) : SIN_REGISTRO)

/**
 * Completa lo que le falta a cada salida de la semana, sin tocar lo que ya está puesto: el conductor que tuvo ese
 * horario la última vez, territorios pegados entre sí que lleven mucho esperando y dónde juntarse.
 * Los de `evitar` se dejan para el final: sirve para proponer otra distinta.
 */
export function proponerSemana(filas: FilaSemana[], contexto: Contexto, evitar: ReadonlySet<number> = new Set()): FilaSemana[] {
  const { territorios, conductores, cercanas, bloqueados } = contexto
  const distancia = medidor(territorios)
  const hechas: FilaSemana[] = []
  for (const fila of filas) {
    const nueva = { ...fila }
    const propuesto = new Set<Propuesto>(fila.propuesto)
    const anteriores = delMismoHorario(fila, cercanas)
    if (!nueva.conductorId) {
      const ocupados = new Set([...hechas, ...filas].filter((f) => f.fecha === fila.fecha && f.hora === fila.hora).map((f) => f.conductorId))
      nueva.conductorId = anteriores.map((s) => s.conductor_id).find((id) => conductores.some((c) => c.id === id) && !ocupados.has(id)) ?? ''
      if (nueva.conductorId) propuesto.add('conductorId')
    }
    if (!nueva.telefono && nueva.territorios.length === 0) {
      const usados = new Set([...hechas, ...filas].flatMap((f) => f.territorios))
      const libres = territorios.filter((t) => !bloqueados.has(t.numero) && !usados.has(t.numero) && !usoReciente(t.numero, fila.fecha, fila.hora, contexto.usos))
      const cuantos = cuantosLleva(anteriores, cercanas)
      const otros = libres.filter((t) => !evitar.has(t.numero))
      nueva.territorios = elegirJuntos(otros.length >= cuantos ? otros : libres, cuantos, fila.fecha, distancia).map((t) => t.numero)
      if (nueva.territorios.length > 0) propuesto.add('territorios')
    }
    if (!nueva.telefono && nueva.lugarId == null && !nueva.lugarNuevo) {
      const lugar = lugarPara(nueva.territorios, contexto)
      if (lugar.lugarId != null || lugar.lugarNuevo) propuesto.add('lugarId')
      Object.assign(nueva, lugar)
    }
    hechas.push(propuesto.size > 0 ? { ...nueva, propuesto: [...propuesto] } : nueva)
  }
  return hechas
}

/** La semana sin los territorios ni los lugares que propuso la app, para proponer otros. Lo que se eligió a mano queda. */
export function sinLoPropuesto(filas: FilaSemana[]): FilaSemana[] {
  return filas.map((f) => ({
    ...f,
    territorios: f.propuesto?.includes('territorios') ? [] : f.territorios,
    ...(f.propuesto?.includes('lugarId') ? { lugarId: null, lugarNuevo: undefined } : {}),
    propuesto: f.propuesto?.filter((p) => p === 'conductorId'),
  }))
}

/** Cuántos territorios lleva la semana, cuántos hacía más de cuatro meses que esperaban y cuántos no tienen ninguna salida anotada. */
export function resumirSemana(filas: FilaSemana[], territorios: Territorio[]): { total: number; viejos: number; sinRegistro: number } {
  const porNumero = new Map(territorios.map((t) => [t.numero, t]))
  const fecha = new Map(filas.flatMap((f) => (f.telefono ? [] : f.territorios.map((n) => [n, f.fecha] as const))))
  const viejos = [...fecha].filter(([n, f]) => {
    const ultima = porNumero.get(n)?.ultima_vez
    return ultima != null && diasEntre(ultima, f) > 120
  })
  const sinRegistro = [...fecha.keys()].filter((n) => !porNumero.get(n)?.ultima_vez).length
  return { total: fecha.size, viejos: viejos.length, sinRegistro }
}

/** Las salidas anteriores del mismo día y hora, de la más nueva a la más vieja. */
function delMismoHorario(fila: FilaSemana, cercanas: Salida[]): Salida[] {
  return cercanas
    .filter((s) => s.fecha < fila.fecha && diaDe(s.fecha) === diaDe(fila.fecha) && horaCorta(s.hora) === fila.hora && (s.por_telefono ?? false) === fila.telefono)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
}

function cuantosLleva(anteriores: Salida[], cercanas: Salida[]): number {
  const deEse = anteriores.find((s) => s.territorios.length > 0)?.territorios.length
  const todas = cercanas.map((s) => s.territorios.length).filter((n) => n > 0).sort((a, b) => a - b)
  return Math.min(deEse ?? todas[Math.floor(todas.length / 2)] ?? CUANTOS, MAXIMO)
}

type Medidor = (a: Territorio, b: Territorio) => number

/** La distancia entre los bordes de dos territorios. Se calcula una sola vez por par, y solo si están cerca. */
function medidor(territorios: Territorio[]): Medidor {
  const cajas = new Map(territorios.map((t) => [t.numero, cajaDe(t)]))
  const sabidas = new Map<string, number>()
  return (a, b) => {
    const clave = a.numero < b.numero ? `${a.numero}-${b.numero}` : `${b.numero}-${a.numero}`
    let metros = sabidas.get(clave)
    if (metros == null) {
      const [ca, cb] = [cajas.get(a.numero)!, cajas.get(b.numero)!]
      const lejos = Math.max(ca[0] - cb[2], cb[0] - ca[2], ca[1] - cb[3], cb[1] - ca[3]) * 88_000
      metros = lejos > METROS_CERCA ? Infinity : metrosEntreFiguras(figura(a), figura(b))
      sabidas.set(clave, metros)
    }
    return metros
  }
}

function cajaDe(t: Territorio): [number, number, number, number] {
  const [xs, ys] = [0, 1].map((eje) => figura(t).map((p) => p[eje]))
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

/** El grupo de territorios pegados que más espera, arrancando desde cada uno de los libres. */
function elegirJuntos(libres: Territorio[], cuantos: number, fecha: string, distancia: Medidor): Territorio[] {
  let mejor: { grupo: Territorio[]; puntos: number } | null = null
  for (const primero of [...libres].sort((a, b) => a.numero - b.numero)) {
    const grupo = [primero]
    let caminar = 0
    while (grupo.length < cuantos) {
      const vecinos = libres
        .filter((t) => !grupo.includes(t))
        .map((t) => ({ t, metros: Math.min(...grupo.map((g) => distancia(g, t))) }))
        .filter((v) => v.metros <= METROS_CERCA)
      if (vecinos.length === 0) break
      // Pegado antes que cerca; entre los pegados, el que más espera, toca a más de los elegidos y es del mismo tipo.
      const valor = ({ t, metros }: (typeof vecinos)[number]) =>
        (metros <= METROS_AL_LADO ? 1000 : -metros) + espera(t, fecha) + 40 * grupo.filter((g) => distancia(g, t) <= METROS_AL_LADO).length + (t.tipo_id === primero.tipo_id ? 60 : 0)
      const elegido = vecinos.reduce((a, b) => (valor(b) > valor(a) ? b : a))
      if (elegido.metros > METROS_AL_LADO) caminar += elegido.metros
      grupo.push(elegido.t)
    }
    // Un grupo incompleto o con que caminar entre medio vale menos.
    const puntos = grupo.reduce((n, t) => n + espera(t, fecha), 0) / cuantos - caminar / 5
    if (!mejor || puntos > mejor.puntos) mejor = { grupo, puntos }
  }
  return (mejor?.grupo ?? []).sort((a, b) => a.numero - b.numero)
}

/** Dónde juntarse para hacer esos territorios: un lugar guardado que quede ahí nomás o, si no, la mejor esquina. */
export function lugarPara(numeros: number[], { territorios, lugares, calles }: Pick<Contexto, 'territorios' | 'lugares' | 'calles'>): Pick<FilaSemana, 'lugarId' | 'lugarNuevo'> {
  const suyos = territorios.filter((t) => numeros.includes(t.numero))
  if (suyos.length === 0) return { lugarId: null, lugarNuevo: undefined }
  const medidos = lugares
    .flatMap((l) => (l.lat == null || l.lng == null ? [] : [{ id: l.id, metros: Math.min(...suyos.map((t) => metrosEntreFiguras([[l.lng!, l.lat!]], figura(t)))) }]))
    .sort((a, b) => a.metros - b.metros)
  const cerca = medidos.at(0)
  if (cerca && cerca.metros <= METROS_LUGAR) return { lugarId: cerca.id, lugarNuevo: undefined }
  const esquina = calles && esquinasRecomendadas(suyos.map((t) => t.limite), calles, 1).at(0)
  if (esquina) {
    const guardada = lugares.find((l) => l.nombre.toLowerCase() === esquina.nombre.toLowerCase() && !l.direccion)
    return guardada ? { lugarId: guardada.id, lugarNuevo: undefined } : { lugarId: null, lugarNuevo: esquina }
  }
  return { lugarId: cerca && cerca.metros <= METROS_LUGAR_LEJOS ? cerca.id : null, lugarNuevo: undefined }
}
