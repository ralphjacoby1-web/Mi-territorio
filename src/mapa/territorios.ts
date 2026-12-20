import type { SupabaseClient } from '@supabase/supabase-js'
import type { Polygon } from 'geojson'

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
