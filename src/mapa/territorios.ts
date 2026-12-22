import type { SupabaseClient } from '@supabase/supabase-js'
import type { FeatureCollection, Polygon } from 'geojson'

export type Territorio = {
  id: number
  numero: number
  nombre: string | null
  tipo: string | null
  tipo_id?: number | null
  tipo_color?: string | null
  /** Fecha (AAAA-MM-DD) de la última salida que ya pasó, o null si nunca se trabajó. */
  ultima_vez?: string | null
  /** A partir de cuántos días sin trabajarse se avisa que "hace mucho". */
  plazo_aviso_dias?: number
  limite: Polygon
}

/** Un tipo de territorio (casas, edificios, negocios…), propio de cada congregación. */
export type Tipo = { id: number; nombre: string; color: string }

/** Color de los territorios que todavía no tienen tipo. */
export const COLOR_SIN_TIPO = '#9ca3af'

/** Trae los territorios de la congregación del usuario, con su límite en GeoJSON. */
export async function cargarTerritorios(client: SupabaseClient): Promise<Territorio[]> {
  const { data, error } = await client.rpc('territorios_mapa')
  if (error) throw error
  return (data ?? []) as Territorio[]
}

/** Paleta para que dos territorios vecinos no queden del mismo color. Sin rojo: es el de los personales. */
const COLORES = ['#f97316', '#3b82f6', '#22a35a', '#8b5cf6', '#7a9a01', '#c08a0a', '#0ea5b7', '#e0489a']

export function colorDe(numero: number): string {
  return COLORES[numero % COLORES.length]
}

/** Colores que se ofrecen al crear un tipo. El rojo no está: es el de los territorios personales. */
export const COLORES_TIPO = ['#16a34a', '#2563eb', '#475569', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777']

export async function cargarTipos(client: SupabaseClient): Promise<Tipo[]> {
  const { data, error } = await client.from('tipos_territorio').select('id, nombre, color').order('nombre')
  if (error) throw error
  return (data ?? []) as Tipo[]
}

/** Crea un tipo en la congregación del usuario. Solo el encargado. */
export async function crearTipo(client: SupabaseClient, nombre: string, color: string): Promise<Tipo> {
  const { data, error } = await client.from('tipos_territorio').insert({ nombre: nombre.trim(), color }).select('id, nombre, color').single()
  if (error) throw errorDeTipo(error, nombre)
  return data as Tipo
}

/** Le cambia el nombre o el color a un tipo. Solo el encargado. */
export async function editarTipo(client: SupabaseClient, id: number, cambios: { nombre?: string; color?: string }): Promise<void> {
  const fila = cambios.nombre != null ? { ...cambios, nombre: cambios.nombre.trim() } : cambios
  const { error } = await client.from('tipos_territorio').update(fila).eq('id', id)
  if (error) throw errorDeTipo(error, cambios.nombre ?? '')
}

/** Borra un tipo: sus territorios quedan sin tipo. Solo el encargado. */
export async function borrarTipo(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from('tipos_territorio').delete().eq('id', id)
  if (error) throw error
}

/** Le pone un tipo a un territorio (o se lo saca con null). Solo el encargado. */
export async function asignarTipo(client: SupabaseClient, numero: number, tipoId: number | null): Promise<void> {
  const { error } = await client.rpc('asignar_tipo_territorio', { p_numero: numero, p_tipo_id: tipoId })
  if (error) throw error
}

function errorDeTipo(error: { code?: string; message?: string }, nombre: string): Error {
  if (error.code === '23505') return new Error(`Ya hay un tipo que se llama "${nombre.trim()}".`)
  if (error.code === '23514') return new Error('Escribí un nombre para el tipo.')
  return new Error(error.message ?? 'No se pudo guardar el tipo.')
}

/** Cuántos días pasaron desde una fecha AAAA-MM-DD hasta hoy. */
export function diasDesde(fecha: string, hoy = new Date()): number {
  const [a, m, d] = fecha.split('-').map(Number)
  const desde = Date.UTC(a, m - 1, d)
  const hasta = Date.UTC(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  return Math.round((hasta - desde) / 86_400_000)
}

/** Guarda el límite de un territorio (o lo crea si ese número no existe). Solo el encargado. */
export async function guardarLimite(client: SupabaseClient, numero: number, limite: Polygon): Promise<void> {
  const { error } = await client.rpc('guardar_limite_territorio', { p_numero: numero, p_limite: limite })
  if (error) throw error
}

/** Saca el territorio del mapa sin borrar su historial. Solo el encargado. */
export async function quitarLimite(client: SupabaseClient, numero: number): Promise<void> {
  const { error } = await client.rpc('quitar_limite_territorio', { p_numero: numero })
  if (error) throw error
}

/** Arma la copia de seguridad: un GeoJSON con todos los territorios tal como están guardados. */
export function armarCopia(
  territorios: Territorio[],
): FeatureCollection<Polygon, { numero: number; nombre: string | null; tipo: string | null; tipo_color: string | null }> {
  return {
    type: 'FeatureCollection',
    features: [...territorios]
      .sort((a, b) => a.numero - b.numero)
      .map((t) => ({
        type: 'Feature',
        properties: { numero: t.numero, nombre: t.nombre, tipo: t.tipo, tipo_color: t.tipo_color ?? null },
        geometry: t.limite,
      })),
  }
}

/**
 * Lee un archivo de copia y dice cuántos territorios trae. Tira un error con un mensaje
 * claro si el archivo no es una copia.
 */
export function leerCopia(texto: string): { copia: FeatureCollection; cantidad: number } {
  let copia: unknown
  try {
    copia = JSON.parse(desdeCsv(texto))
  } catch {
    throw new Error('El archivo no es una copia de territorios (no se puede leer).')
  }
  const c = copia as Partial<FeatureCollection>
  if (c?.type !== 'FeatureCollection' || !Array.isArray(c.features)) {
    throw new Error('El archivo no es una copia de territorios.')
  }
  if (c.features.length === 0) throw new Error('La copia no trae ningún territorio.')
  return { copia: c as FeatureCollection, cantidad: c.features.length }
}

/** Vuelve a cargar una copia: reemplaza los límites de los territorios que trae. Solo el encargado. */
export async function restaurarCopia(client: SupabaseClient, copia: FeatureCollection): Promise<number> {
  const { data, error } = await client.rpc('restaurar_territorios', { p_copia: copia })
  if (error) throw error
  return data as number
}

/**
 * La copia que se saca desde el SQL Editor de Supabase se baja como CSV de una sola celda
 * (encabezado "geojson" y el JSON entre comillas). La convierte al JSON de adentro.
 */
function desdeCsv(texto: string): string {
  const limpio = texto.replace(/^\uFEFF/, '').trim()
  if (limpio.startsWith('{')) return limpio
  const salto = limpio.indexOf('\n')
  const celda = (salto >= 0 ? limpio.slice(salto + 1) : limpio).trim()
  return celda.startsWith('"') && celda.endsWith('"') ? celda.slice(1, -1).replaceAll('""', '"') : celda
}
