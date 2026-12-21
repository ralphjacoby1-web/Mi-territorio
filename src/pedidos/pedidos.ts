import type { SupabaseClient } from '@supabase/supabase-js'
import { avisarCambio } from '../avisos/avisos'
import { usoReciente, type Uso } from '../historial/historial'
import type { Territorio } from '../mapa/territorios'
import type { Salida } from '../salidas/salidas'

export type Pedido = {
  id: number
  salida_id: number
  /** AAAA-MM-DD, de la salida. */
  fecha: string
  hora: string
  conductor: string
  territorio_id: number
  numero: number
  estado: 'pendiente' | 'aprobado' | 'rechazado'
  motivo_rechazo: string | null
  fecha_pedido: string
  fecha_resolucion: string | null
}

/** Los pedidos de una salida o, sin salida, los pendientes y los respondidos hace poco. */
export async function cargarPedidos(client: SupabaseClient, salidaId: number | null = null): Promise<Pedido[]> {
  const { data, error } = await client.rpc('pedidos_extra_lista', { p_salida: salidaId })
  if (error) throw error
  return (data ?? []) as Pedido[]
}

export async function pedirTerritorio(client: SupabaseClient, salidaId: number, numero: number): Promise<void> {
  const { error } = await client.rpc('pedir_territorio_extra', { p_salida: salidaId, p_numero: numero })
  if (error) throw error
}

export async function cancelarPedido(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from('pedidos_extra').delete().eq('id', id)
  if (error) throw error
}

export async function responderPedido(client: SupabaseClient, id: number, aprobar: boolean, motivo = ''): Promise<void> {
  const { error } = await client.rpc('responder_pedido_extra', { p_id: id, p_aprobar: aprobar, p_motivo: motivo })
  if (error) throw error
  avisarCambio()
}

/** Ids de los territorios que tiene alguien en forma personal. */
export async function cargarEntregados(client: SupabaseClient): Promise<number[]> {
  const { data, error } = await client.rpc('territorios_entregados')
  if (error) throw error
  return (data ?? []) as number[]
}

// --- Sugerencias cercanas ----------------------------------------------------------

/** metros: distancia a la salida, o null si la salida no tiene territorios ni lugar. */
export type Sugerencia = { territorio: Territorio; metros: number | null }

/** Hasta esta distancia dos territorios se consideran pegados (una calle de por medio). */
const METROS_AL_LADO = 40

/**
 * Territorios para pedir: los más cercanos a los de la salida (o al lugar de encuentro, si no tiene),
 * sin los que ya tiene, los excluidos ni los trabajados hace poco. A igual distancia,
 * primero el que hace más que no se trabaja.
 */
export function sugerencias(salida: Salida, territorios: Territorio[], usos: Uso[], excluidos: number[], cantidad = 4): Sugerencia[] {
  const propios = new Set(salida.territorios.map((t) => t.numero))
  const desde: Punto[][] = territorios.filter((t) => propios.has(t.numero)).map((t) => t.limite.coordinates[0] as Punto[])
  if (desde.length === 0 && salida.lugar?.lat != null && salida.lugar.lng != null) desde.push([[salida.lugar.lng, salida.lugar.lat]])
  const tramo = (metros: number | null) => (metros == null || metros <= METROS_AL_LADO ? 0 : Math.ceil(metros / 100))
  return territorios
    .filter((t) => !propios.has(t.numero) && !excluidos.includes(t.numero) && !usoReciente(t.numero, salida.fecha, salida.hora, usos))
    .map((territorio) => ({
      territorio,
      metros: desde.length ? Math.min(...desde.map((d) => distancia(d, territorio.limite.coordinates[0] as Punto[]))) : null,
    }))
    .sort(
      (a, b) =>
        tramo(a.metros) - tramo(b.metros) ||
        (a.territorio.ultima_vez ?? '').localeCompare(b.territorio.ultima_vez ?? '') ||
        a.territorio.numero - b.territorio.numero,
    )
    .slice(0, cantidad)
}

export function textoCercania(metros: number | null): string {
  if (metros == null) return ''
  if (metros <= METROS_AL_LADO) return 'al lado'
  if (metros < 950) return `a ${Math.ceil(metros / 50) * 50} m`
  return `a ${(metros / 1000).toFixed(1).replace('.', ',')} km`
}

/** [lng, lat] */
type Punto = [number, number]

/** Metros entre los bordes de dos figuras: del vértice de una al lado más cercano de la otra. */
function distancia(a: Punto[], b: Punto[]): number {
  const escala = Math.cos((a[0][1] * Math.PI) / 180)
  const enMetros = (ps: Punto[]): Punto[] => ps.map(([x, y]) => [x * escala * 111_320, y * 111_320])
  const [ma, mb] = [enMetros(a), enMetros(b)]
  return Math.min(deVerticesALados(ma, mb), deVerticesALados(mb, ma))
}

function deVerticesALados(vertices: Punto[], figura: Punto[]): number {
  let minimo = Infinity
  for (const [px, py] of vertices) {
    for (let i = 0; i < figura.length; i++) {
      const [ax, ay] = figura[i]
      const [bx, by] = figura[Math.min(i + 1, figura.length - 1)]
      const largo = (bx - ax) ** 2 + (by - ay) ** 2
      const t = largo ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / largo)) : 0
      minimo = Math.min(minimo, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)))
    }
  }
  return minimo
}
