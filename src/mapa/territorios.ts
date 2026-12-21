import type { SupabaseClient } from '@supabase/supabase-js'
import type { FeatureCollection, Polygon } from 'geojson'

export type Territorio = {
  id: number
  numero: number
  nombre: string | null
  tipo: string | null
  limite: Polygon
}

/** Trae los territorios de la congregación del usuario, con su límite en GeoJSON. */
export async function cargarTerritorios(client: SupabaseClient): Promise<Territorio[]> {
  const { data, error } = await client.rpc('territorios_mapa')
  if (error) throw error
  return (data ?? []) as Territorio[]
}

/** Paleta para que dos territorios vecinos no queden del mismo color. */
const COLORES = ['#e6550d', '#3182bd', '#31a354', '#756bb1', '#d6616b', '#8c6d31', '#17becf', '#e377c2']

export function colorDe(numero: number): string {
  return COLORES[numero % COLORES.length]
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
export function armarCopia(territorios: Territorio[]): FeatureCollection<Polygon, { numero: number; nombre: string | null }> {
  return {
    type: 'FeatureCollection',
    features: [...territorios]
      .sort((a, b) => a.numero - b.numero)
      .map((t) => ({ type: 'Feature', properties: { numero: t.numero, nombre: t.nombre }, geometry: t.limite })),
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
