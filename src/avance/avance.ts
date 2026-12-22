import type { SupabaseClient } from '@supabase/supabase-js'
import type { Manzana } from '../calles/manzanas'
import type { Territorio } from '../mapa/territorios'
import type { Salida } from '../salidas/salidas'

/** Lo marcado en una salida. Cada cuadra va como "manzana/cuadra". */
export type Avance = {
  territorio_id: number
  hechas: string[]
  /** Las veces anteriores que se trabajó el territorio, de la más vieja a la más nueva. */
  anteriores: { fecha: string; hechas: string[] }[]
}

export type NoVisitar = {
  id: number
  territorio_id: number
  direccion: string
  nota: string | null
  fecha: string
  cargado_por: string
  autor: string | null
  /** Las cargadas antes de tener mapa pueden no tener punto. */
  lat: number | null
  lng: number | null
}

/** Una marca que todavía no se mandó (o se está mandando). */
export type Marca = { territorioId: number; manzana: Manzana; cuadras: string[]; hechas: boolean }

export const claveCuadra = (manzana: Manzana, cuadra: { clave: string }) => `${manzana.clave}/${cuadra.clave}`
export const clavesDe = (manzanas: Manzana[]) => manzanas.flatMap((m) => m.cuadras.map((c) => claveCuadra(m, c)))

export const estaHecha = (manzana: Manzana, hechas: ReadonlySet<string>) => manzana.cuadras.every((c) => hechas.has(claveCuadra(manzana, c)))

/** Cuántas manzanas están hechas enteras, entre todos los territorios. */
export function cuantasManzanas(territorios: { manzanas: Manzana[]; hechas: ReadonlySet<string> }[]): { hechas: number; total: number } {
  return {
    hechas: territorios.reduce((n, t) => n + t.manzanas.filter((m) => estaHecha(m, t.hechas)).length, 0),
    total: territorios.reduce((n, t) => n + t.manzanas.length, 0),
  }
}

export async function cargarAvance(client: SupabaseClient, salidaId: number): Promise<Avance[]> {
  const { data, error } = await client.rpc('avance_salida', { p_salida: salidaId })
  if (error) throw error
  return (data ?? []) as Avance[]
}

export async function enviarMarca(client: SupabaseClient, salidaId: number, { territorioId, manzana, cuadras, hechas }: Marca): Promise<void> {
  const { error } = await client.rpc('marcar_cuadras', {
    p_salida: salidaId,
    p_territorio: territorioId,
    p_manzana: { clave: manzana.clave, cuadras: manzana.cuadras.map(({ clave, calle, linea }) => ({ clave, calle, linea })) },
    p_cuadras: cuadras,
    p_hechas: hechas,
  })
  if (error) throw error
}

/** Las cuadras hechas de cada territorio, con las marcas sin mandar ya puestas. */
export function aplicarMarcas(hechas: Record<number, string[]>, marcas: Marca[]): Record<number, string[]> {
  const resultado = { ...hechas }
  for (const m of marcas) {
    const claves = m.cuadras.map((c) => `${m.manzana.clave}/${c}`)
    const antes = (resultado[m.territorioId] ?? []).filter((c) => !claves.includes(c))
    resultado[m.territorioId] = m.hechas ? [...antes, ...claves] : antes
  }
  return resultado
}

/** La base rechazó la marca (salida cerrada, territorio cambiado): no sirve reintentar. */
export function esRechazo(err: unknown): boolean {
  const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : ''
  return ['22023', '42501', '23503', '22P02'].includes(code)
}

/**
 * Qué cuadras faltaron de la última vuelta al territorio, o null si se terminó.
 * Lo hecho se va sumando de una salida a otra hasta completar el territorio, y ahí arranca otra vuelta.
 * Una vez trabajado sin marcar ninguna cuadra cuenta como completo: no se sabe qué faltó.
 */
export function faltaron(claves: string[], anteriores: Avance['anteriores']): { fecha: string; cuadras: string[] } | null {
  let hechas = new Set<string>()
  let fecha = ''
  for (const a of anteriores) {
    const conocidas = claves.filter((c) => a.hechas.includes(c))
    if (conocidas.length === 0) hechas = new Set()
    else {
      conocidas.forEach((c) => hechas.add(c))
      fecha = a.fecha
      if (hechas.size === claves.length) hechas = new Set()
    }
  }
  return hechas.size === 0 ? null : { fecha, cuadras: claves.filter((c) => !hechas.has(c)) }
}

// --- No visitar -------------------------------------------------------------------

export async function cargarNoVisitar(client: SupabaseClient, territorios: number[]): Promise<NoVisitar[]> {
  const { data, error } = await client.rpc('no_visitar_lista', { p_territorios: territorios })
  if (error) throw error
  return (data ?? []) as NoVisitar[]
}

export async function guardarNoVisitar(
  client: SupabaseClient,
  n: { id: number | null; territorioId: number; direccion: string; nota: string; lat: number; lng: number; fecha: string },
): Promise<void> {
  const { error } = await client.rpc('guardar_no_visitar', {
    p_id: n.id,
    p_territorio: n.territorioId,
    p_direccion: n.direccion,
    p_nota: n.nota,
    p_lat: n.lat,
    p_lng: n.lng,
    p_fecha: n.fecha,
  })
  if (error) throw error
}

/** Solo el encargado (lo controla la base: si no puede, no borra ninguna). */
export async function borrarNoVisitar(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from('no_visitar').delete().eq('id', id)
  if (error) throw error
}

// --- Para usar sin internet --------------------------------------------------------

export type Guardado = { salida: Salida; territorios: Territorio[]; avance: Avance[]; noVisitar: NoVisitar[] }

const claveDatos = (usuarioId: string, salidaId: number) => `mi-territorio:avance:${usuarioId}:${salidaId}`
const claveMarcas = (usuarioId: string, salidaId: number) => `mi-territorio:marcas:${usuarioId}:${salidaId}`

function leer<T>(clave: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(clave) ?? 'null') as T | null
  } catch {
    return null
  }
}

function escribir(clave: string, valor: unknown) {
  try {
    if (valor == null) localStorage.removeItem(clave)
    else localStorage.setItem(clave, JSON.stringify(valor))
  } catch {
    // Sin lugar: solo no queda para usar sin internet.
  }
}

export const leerGuardado = (usuarioId: string, salidaId: number) => leer<Guardado>(claveDatos(usuarioId, salidaId))

/** Guarda la salida y borra las guardadas de hace más de un mes. */
export function guardarParaSinInternet(usuarioId: string, datos: Guardado) {
  const prefijo = `mi-territorio:avance:${usuarioId}:`
  const limite = Date.now() - 30 * 86_400_000
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith(prefijo) && Date.parse(leer<Guardado>(k)?.salida.fecha ?? '') < limite) localStorage.removeItem(k)
  }
  escribir(claveDatos(usuarioId, datos.salida.id), datos)
}

export const leerMarcas = (usuarioId: string, salidaId: number) => leer<Marca[]>(claveMarcas(usuarioId, salidaId)) ?? []
export const guardarMarcas = (usuarioId: string, salidaId: number, marcas: Marca[]) =>
  escribir(claveMarcas(usuarioId, salidaId), marcas.length ? marcas : null)

/**
 * Manda lo que quedó marcado sin internet en cualquier salida, sin tener que abrirla.
 * Si algo se rechaza queda guardado: al abrir la salida se ve por qué.
 */
export async function enviarPendientes(client: SupabaseClient, usuarioId: string): Promise<void> {
  const prefijo = claveMarcas(usuarioId, 0).slice(0, -1)
  for (const clave of Object.keys(localStorage).filter((k) => k.startsWith(prefijo))) {
    const salidaId = Number(clave.slice(prefijo.length))
    for (let marcas = leerMarcas(usuarioId, salidaId); marcas.length > 0; marcas = leerMarcas(usuarioId, salidaId)) {
      try {
        await enviarMarca(client, salidaId, marcas[0])
      } catch {
        break
      }
      guardarMarcas(usuarioId, salidaId, leerMarcas(usuarioId, salidaId).slice(1))
    }
  }
}
