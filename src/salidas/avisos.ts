import type { SupabaseClient } from '@supabase/supabase-js'

export type AvisoCambioLugar = { id: number; mensaje: string }

/** Los cambios de lugar de encuentro que hicieron los conductores y el encargado todavía no marcó como vistos. */
export async function cargarCambiosDeLugar(client: SupabaseClient): Promise<AvisoCambioLugar[]> {
  const { data, error } = await client
    .from('notificaciones')
    .select('id, mensaje')
    .eq('tipo', 'cambio_lugar')
    .eq('resuelta', false)
    .order('fecha', { ascending: false })
  if (error) throw error
  return (data ?? []) as AvisoCambioLugar[]
}

export async function marcarAvisoVisto(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from('notificaciones').update({ resuelta: true }).eq('id', id)
  if (error) throw error
}
