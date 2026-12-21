import type { SupabaseClient } from '@supabase/supabase-js'

export type Aviso = {
  id: number
  tipo: 'sin_trabajar' | 'personal_vencido' | 'pedido_extra' | 'cambio_lugar'
  mensaje: string
  urgente: boolean
  fecha: string
  fecha_resolucion: string | null
  territorio_id: number | null
  numero: number | null
  plazo_aviso_dias: number | null
  pedido_id: number | null
}

/** Se dispara cuando cambia la cantidad de avisos pendientes, para que la campanita se actualice. */
const EVENTO = 'mi-territorio:avisos'

export function avisarCambio() {
  window.dispatchEvent(new Event(EVENTO))
}

export function alCambiarAvisos(hacer: () => void): () => void {
  window.addEventListener(EVENTO, hacer)
  return () => window.removeEventListener(EVENTO, hacer)
}

export async function contarPendientes(client: SupabaseClient): Promise<number> {
  const { data, error } = await client.rpc('avisos_pendientes')
  if (error) throw error
  return (data as number | null) ?? 0
}

/** Revisa los plazos en el momento (además de la revisión diaria de la base). */
export async function revisarAvisos(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('revisar_avisos')
  if (error) throw error
}

export async function cargarAvisos(client: SupabaseClient, resueltos = false): Promise<Aviso[]> {
  const { data, error } = await client.rpc('avisos_lista', { p_resueltos: resueltos })
  if (error) throw error
  return (data ?? []) as Aviso[]
}

export async function resolverAviso(client: SupabaseClient, id: number, resuelto = true): Promise<void> {
  const { error } = await client.rpc('resolver_aviso', { p_id: id, p_resuelto: resuelto })
  if (error) throw error
  avisarCambio()
}

/** A partir de cuántos días sin trabajarse avisa por este territorio. */
export async function cambiarPlazo(client: SupabaseClient, territorioId: number, dias: number): Promise<void> {
  const { error } = await client.rpc('cambiar_plazo_territorio', { p_territorio: territorioId, p_dias: dias })
  if (error) throw error
  avisarCambio()
}
