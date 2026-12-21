import type { SupabaseClient } from '@supabase/supabase-js'
import type { Territorio } from '../mapa/territorios'
import { diasEntre, horaCorta, hoyLocal, type Salida } from '../salidas/salidas'

// --- Historial y cierre (RF16) -------------------------------------------------

/** Una vez que se trabajó un territorio. */
export type Trabajo = {
  salida_id: number
  fecha: string
  hora: string
  conductor: string
  lugar: string | null
  grupos: string[]
  toda_congregacion: boolean
  /** false: la salida ya pasó pero nadie la cerró. */
  cerrada: boolean
}

export async function cargarHistorial(client: SupabaseClient, territorioId: number): Promise<Trabajo[]> {
  const { data, error } = await client.rpc('historial_territorio', { p_territorio: territorioId })
  if (error) throw error
  return (data ?? []) as Trabajo[]
}

/** Cierra la salida: sus territorios quedan en el historial, menos los que no se trabajaron (ids). */
export async function cerrarSalida(client: SupabaseClient, id: number, noTrabajados: number[]): Promise<void> {
  const { error } = await client.rpc('cerrar_salida', { p_id: id, p_no_trabajados: noTrabajados })
  if (error) throw error
}

export async function reabrirSalida(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.rpc('reabrir_salida', { p_id: id })
  if (error) throw error
}

/** Una salida se puede cerrar desde que empezó. Las que son por teléfono no llevan territorios. */
export function sePuedeCerrar(s: Salida, ahora = new Date()): boolean {
  if (s.cerrada || s.por_telefono || s.territorios.length === 0) return false
  return `${s.fecha} ${horaCorta(s.hora)}` <= `${hoyLocal(ahora)} ${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`
}

// --- Aviso de territorios recientes (RF09) ---------------------------------------

export type Franja = 'mañana' | 'tarde'

/** "La misma hora" es la misma franja: a la mañana (hasta las 13) o a la tarde. */
export function franjaDe(hora: string): Franja {
  return horaCorta(hora) < '13:00' ? 'mañana' : 'tarde'
}

/** Menos de estos días en la misma franja, o en la otra, y se avisa. */
export const DIAS_MISMA_FRANJA = 14
export const DIAS_OTRA_FRANJA = 7

/** Otra salida que usa un territorio: ya hecha o programada. */
export type Uso = { fecha: string; hora: string; conductor: string; territorios: number[] }

export type Reciente = { numero: number; uso: Uso }

/** Los usos de las salidas guardadas, sin los territorios que al final no se trabajaron. */
export function usosDe(salidas: Salida[]): Uso[] {
  return salidas
    .filter((s) => !s.por_telefono)
    .map((s) => ({ fecha: s.fecha, hora: s.hora, conductor: s.conductor, territorios: s.territorios.filter((t) => t.trabajado !== false).map((t) => t.numero) }))
}

/**
 * El uso más cercano que choca con asignar el territorio a esa fecha y hora, o null.
 * También mira las salidas programadas, antes o después: la semana se arma por adelantado.
 */
export function usoReciente(numero: number, fecha: string, hora: string, usos: Uso[]): Uso | null {
  if (!fecha || !hora) return null
  let cercano: { uso: Uso; dias: number } | null = null
  for (const uso of usos) {
    if (!uso.hora || !uso.territorios.includes(numero)) continue
    const dias = Math.abs(diasEntre(uso.fecha, fecha))
    const limite = franjaDe(uso.hora) === franjaDe(hora) ? DIAS_MISMA_FRANJA : DIAS_OTRA_FRANJA
    if (dias < limite && (!cercano || dias < cercano.dias)) cercano = { uso, dias }
  }
  return cercano?.uso ?? null
}

export function recientesDe(numeros: number[], fecha: string, hora: string, usos: Uso[]): Reciente[] {
  return numeros.flatMap((numero) => {
    const uso = usoReciente(numero, fecha, hora, usos)
    return uso ? [{ numero, uso }] : []
  })
}

export function textoReciente({ numero, uso }: Reciente, fecha: string, hoy = hoyLocal()): string {
  const de = uso.conductor ? ` de ${uso.conductor}` : ''
  if (uso.fecha === fecha) return `El ${numero} ya está en la salida de las ${horaCorta(uso.hora)}${de}.`
  const [a, m, d] = uso.fecha.split('-').map(Number)
  const dia = `${new Date(a, m - 1, d).toLocaleDateString('es-AR', { weekday: 'long' })} ${d}/${m}`
  const dias = diasEntre(uso.fecha, fecha)
  const distancia = `${Math.abs(dias)} ${Math.abs(dias) === 1 ? 'día' : 'días'} ${dias > 0 ? 'antes' : 'después'}`
  const cuando = `${dia} a la ${franjaDe(uso.hora)}`
  return uso.fecha < hoy
    ? `El ${numero} se trabajó el ${cuando}, ${distancia}${uso.conductor ? ` (salida${de})` : ''}.`
    : `El ${numero} ya está en la salida del ${cuando}${de}, ${distancia}.`
}

/**
 * Otros territorios del mismo tipo para usar en lugar de uno reciente: primero los que hace
 * más que no se trabajan (o no tienen registro) y, a igual fecha, los más cercanos.
 */
export function alternativas(
  numero: number,
  fecha: string,
  hora: string,
  territorios: Territorio[],
  usos: Uso[],
  excluidos: number[],
  cantidad = 3,
): Territorio[] {
  const actual = territorios.find((t) => t.numero === numero)
  if (!actual) return []
  const desde = centro(actual)
  const distancia = (t: Territorio) => {
    const c = centro(t)
    return Math.hypot((c[0] - desde[0]) * Math.cos((desde[1] * Math.PI) / 180), c[1] - desde[1])
  }
  return territorios
    .filter((t) => t.numero !== numero && (t.tipo_id ?? null) === (actual.tipo_id ?? null))
    .filter((t) => !excluidos.includes(t.numero) && !usoReciente(t.numero, fecha, hora, usos))
    .sort((a, b) => (a.ultima_vez ?? '').localeCompare(b.ultima_vez ?? '') || distancia(a) - distancia(b))
    .slice(0, cantidad)
}

function centro(t: Territorio): [number, number] {
  const puntos = t.limite.coordinates[0]
  const x = puntos.map((p) => p[0])
  const y = puntos.map((p) => p[1])
  return [(Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2]
}
