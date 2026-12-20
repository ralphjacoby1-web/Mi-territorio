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
