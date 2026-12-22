import type { SupabaseClient } from '@supabase/supabase-js'
import { lunesDe, sumarDias } from '../planilla/planilla'
import { nivelDe, registrosDe, ultimasVeces, type Registro } from '../reportes/reportes'
import { cargarSalidas, diasEntre, type Salida } from '../salidas/salidas'
import { COLOR_PERSONAL } from './crear'
import { COLOR_SIN_TIPO, type Territorio } from './territorios'

/** Las formas de mirar el mapa. Siempre arranca en la normal. */
export type Vista = 'normal' | 'tipos' | 'semana' | 'calor'

export const VISTAS: { id: Vista; nombre: string }[] = [
  { id: 'normal', nombre: 'Normal' },
  { id: 'tipos', nombre: 'Tipos' },
  { id: 'semana', nombre: 'Semana' },
  { id: 'calor', nombre: 'Calor' },
]

/** Cómo se dibuja un territorio. "letra" es el color del número; sin eso va el del texto, con un borde claro. */
export type Pintura = { relleno: string; opacidad: number; borde: string; grosor: number; letra?: string }

const LIBRE: Pintura = { relleno: 'var(--territorio)', opacidad: 1, borde: 'var(--territorio-borde)', grosor: 1.2 }

export function pintar(
  t: Territorio,
  { vista, personal, elegido, enSemana, ultima, fecha }: { vista: Vista; personal: boolean; elegido: boolean; enSemana: boolean; ultima?: string; fecha: string },
): Pintura {
  if (personal) return { relleno: COLOR_PERSONAL, opacidad: 0.88, borde: elegido ? 'var(--texto)' : COLOR_PERSONAL, grosor: elegido ? 4 : 1.2 }
  const p = segunVista(t, vista, enSemana, ultima, fecha)
  if (!elegido) return p
  if (vista === 'normal') return { relleno: 'var(--primario)', opacidad: 0.94, borde: 'var(--primario)', grosor: 4, letra: 'var(--sobre-primario)' }
  // Con los territorios ya pintados, el elegido se marca con el borde.
  return { ...p, borde: vista === 'semana' ? 'var(--yo)' : 'var(--texto)', grosor: 4 }
}

function segunVista(t: Territorio, vista: Vista, enSemana: boolean, ultima: string | undefined, fecha: string): Pintura {
  if (vista === 'tipos') {
    const color = t.tipo_color ?? COLOR_SIN_TIPO
    return { relleno: color, opacidad: 0.5, borde: color, grosor: 1.5 }
  }
  if (vista === 'semana')
    return enSemana
      ? { relleno: 'var(--primario)', opacidad: 0.94, borde: 'var(--halo)', grosor: 1.2, letra: 'var(--sobre-primario)' }
      : LIBRE
  if (vista === 'calor' && ultima) {
    const nivel = nivelDe(diasEntre(ultima, fecha))
    return { relleno: `var(--calor-${nivel})`, opacidad: 0.94, borde: 'var(--halo)', grosor: 1.2, letra: `var(--sobre-calor-${nivel})` }
  }
  return LIBRE
}

// --- Semana -------------------------------------------------------------------

/** Esta semana y la que viene. */
export type DosSemanas = { lunes: string; territorios: Set<number> }[]

export async function cargarSemanas(client: SupabaseClient, hoy: string): Promise<DosSemanas> {
  const lunes = lunesDe(hoy)
  const salidas = await cargarSalidas(client, { desde: lunes, hasta: sumarDias(lunes, 13) })
  return [lunes, sumarDias(lunes, 7)].map((l) => ({ lunes: l, territorios: territoriosDe(salidas.filter((s) => lunesDe(s.fecha) === l)) }))
}

function territoriosDe(salidas: Salida[]): Set<number> {
  return new Set(salidas.filter((s) => !s.por_telefono).flatMap((s) => s.territorios.filter((t) => t.trabajado !== false).map((t) => t.numero)))
}

// --- Calor --------------------------------------------------------------------

/** Cuántas semanas para atrás se puede llevar la vista de calor. */
export const SEMANAS_ATRAS = 52
/** Desde este nivel (más de cuatro meses) se cuenta como que espera. */
const NIVEL_QUE_ESPERA = 3

/** Dos años de salidas, para saber cuánto esperaba cada territorio hace un año. De a medio año: la base devuelve hasta 1000 filas. */
export async function cargarRegistros(client: SupabaseClient, hoy: string): Promise<Registro[]> {
  const MEDIO = 183
  const tramos = [3, 2, 1, 0].map((n) => ({ desde: sumarDias(hoy, -MEDIO * (n + 1) + 1), hasta: sumarDias(hoy, -MEDIO * n) }))
  const salidas = (await Promise.all(tramos.map((t) => cargarSalidas(client, t)))).flat()
  return registrosDe(salidas, [], hoy)
}

/** Hasta dónde se puede ir para atrás: un año, o desde que hay algo registrado. */
export function semanasConDatos(registros: Registro[], hoy: string): number {
  const primera = registros.reduce((min, r) => (r.fecha < min ? r.fecha : min), hoy)
  return Math.min(SEMANAS_ATRAS, Math.floor(diasEntre(primera, hoy) / 7))
}

/** La última vez que se trabajó cada territorio, mirado desde esa fecha. */
export function ultimasAl(registros: Registro[], territorios: Territorio[], fecha: string): Map<number, string> {
  const ultimas = ultimasVeces(registros, fecha)
  for (const t of territorios) if (t.ultima_vez && t.ultima_vez <= fecha && t.ultima_vez > (ultimas.get(t.numero) ?? '')) ultimas.set(t.numero, t.ultima_vez)
  return ultimas
}

export function cuantosEsperan(ultimas: Map<number, string>, territorios: Territorio[], personales: ReadonlyMap<number, unknown>, fecha: string): { esperan: number; sinRegistro: number } {
  let esperan = 0
  let sinRegistro = 0
  for (const { numero } of territorios) {
    if (personales.has(numero)) continue
    const ultima = ultimas.get(numero)
    if (!ultima) sinRegistro++
    else if (nivelDe(diasEntre(ultima, fecha)) >= NIVEL_QUE_ESPERA) esperan++
  }
  return { esperan, sinRegistro }
}
