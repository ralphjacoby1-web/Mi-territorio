import type { SupabaseClient } from '@supabase/supabase-js'
import type { Esquina } from '../calles/calles'
import { horaCorta, listaDe, type Grupo, type Salida } from '../salidas/salidas'

/** Un horario que se repite todas las semanas. */
export type SalidaFija = {
  id: number
  /** 1 = lunes … 7 = domingo */
  dia: number
  hora: string
  toda_congregacion: boolean
  por_telefono: boolean
  grupos: Grupo[]
}

export type DatosFija = { id: number | null; dia: number; hora: string; toda: boolean; telefono: boolean; grupos: number[] }

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

/** Lo que se completa de cada salida al armar la semana. */
export type FilaSemana = {
  clave: string
  fijaId: number | null
  salidaId: number | null
  fecha: string
  hora: string
  conductorId: string
  lugarId: number | null
  /** Una esquina que propuso la app y todavía no es un lugar guardado: se guarda al crear la semana. */
  lugarNuevo?: Esquina
  toda: boolean
  telefono: boolean
  grupos: number[]
  /** Números de territorio, no ids. */
  territorios: number[]
  /** Lo que completó la app y nadie cambió todavía. */
  propuesto?: Propuesto[]
  /** Esta semana no se hace: al guardar se saca. El horario fijo queda. */
  sacada?: boolean
}

export type Propuesto = 'conductorId' | 'territorios' | 'lugarId'

/** Una fila de la planilla, ya en texto. */
export type FilaPlanilla = { dia: number; hora: string; lugar: string; conductor: string; grupo: string; territorio: string }

// --- Fechas -----------------------------------------------------------------

function aFecha(fecha: string): Date {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d))
}

export function sumarDias(fecha: string, dias: number): string {
  const f = aFecha(fecha)
  f.setUTCDate(f.getUTCDate() + dias)
  return f.toISOString().slice(0, 10)
}

/** 1 = lunes … 7 = domingo */
export function diaDe(fecha: string): number {
  return aFecha(fecha).getUTCDay() || 7
}

/** El lunes de la semana de esa fecha. */
export function lunesDe(fecha: string): string {
  return sumarDias(fecha, 1 - diaDe(fecha))
}

/** La pantalla Planilla llega hasta la semana pasada; las más viejas se miran en Reportes. */
export function primerLunes(hoy: string): string {
  return sumarDias(lunesDe(hoy), -7)
}

/** "14 al 20 de diciembre" o "28 de diciembre al 3 de enero". */
export function rangoSemana(lunes: string): string {
  const domingo = sumarDias(lunes, 6)
  const mes = (f: string) => aFecha(f).toLocaleDateString('es-AR', { month: 'long', timeZone: 'UTC' })
  const dia = (f: string) => aFecha(f).getUTCDate()
  const fin = `${dia(domingo)} de ${mes(domingo)}`
  return mes(lunes) === mes(domingo) ? `${dia(lunes)} al ${fin}` : `${dia(lunes)} de ${mes(lunes)} al ${fin}`
}

export function tituloPlanilla(lunes: string, grupo?: string): string {
  return `PROGRAMA DE PREDICACIÓN DEL ${rangoSemana(lunes)}${grupo ? ` - ${grupo}` : ''}`.toUpperCase()
}

// --- Planilla ---------------------------------------------------------------

/** "Grupo 3" va como "3" en la planilla; un grupo sin número va con su nombre. */
export function grupoCorto(nombre: string): string {
  return nombre.match(/\d+/)?.[0] ?? nombre
}

export function ordenarGrupos<T extends Grupo>(grupos: T[]): T[] {
  return [...grupos].sort((a, b) => grupoCorto(a.nombre).localeCompare(grupoCorto(b.nombre), 'es', { numeric: true }))
}

/** Qué le falta a una salida para poder ir en la planilla. */
export function faltaEnSalida(s: Salida): string[] {
  const falta: string[] = []
  if (!s.toda_congregacion && s.grupos.length === 0) falta.push('grupos')
  if (!s.por_telefono && !s.lugar) falta.push('lugar de encuentro')
  if (!s.por_telefono && s.territorios.length === 0) falta.push('territorios')
  return falta
}

/** Lo que falta, dicho de corrido: "faltan los grupos y los territorios". */
export function decirFalta(falta: string[]): string {
  const cosas = falta.map((f) => `${f === 'hora' ? 'la' : f === 'grupos' || f === 'territorios' ? 'los' : 'el'} ${f}`)
  return `${cosas.length > 1 || cosas[0].startsWith('los') ? 'faltan' : 'falta'} ${listaDe(cosas)}`
}

export function filasPlanilla(salidas: Salida[], grupoId: number | null = null): FilaPlanilla[] {
  return salidas
    .filter((s) => grupoId == null || s.toda_congregacion || s.grupos.some((g) => g.id === grupoId))
    .map((s) => ({
      dia: diaDe(s.fecha),
      hora: horaCorta(s.hora).replace(/^0/, ''),
      lugar: s.por_telefono ? 'Zoom' : s.lugar ? s.lugar.nombre + (s.lugar.direccion ? ` (${s.lugar.direccion})` : '') : '',
      conductor: s.conductor,
      grupo: s.toda_congregacion ? 'Cong' : ordenarGrupos(s.grupos).map((g) => grupoCorto(g.nombre)).join('-'),
      territorio: s.por_telefono ? 'Teléfono' : s.territorios.map((t) => t.numero).join('-'),
    }))
}

/** Junta las filas de un mismo día (que ya vienen ordenadas) para dibujar la celda del día una sola vez. */
export function porDia(filas: FilaPlanilla[]): { dia: number; filas: FilaPlanilla[] }[] {
  const dias: { dia: number; filas: FilaPlanilla[] }[] = []
  for (const f of filas) {
    const ultimo = dias.at(-1)
    if (ultimo?.dia === f.dia) ultimo.filas.push(f)
    else dias.push({ dia: f.dia, filas: [f] })
  }
  return dias
}

// --- Armar la semana ----------------------------------------------------------

export function filaDeFija(f: SalidaFija, lunes: string): FilaSemana {
  return {
    clave: `f${f.id}`,
    fijaId: f.id,
    salidaId: null,
    fecha: sumarDias(lunes, f.dia - 1),
    hora: horaCorta(f.hora),
    conductorId: '',
    lugarId: null,
    toda: f.toda_congregacion,
    telefono: f.por_telefono,
    grupos: f.grupos.map((g) => g.id),
    territorios: [],
  }
}

export function filaDeSalida(s: Salida): FilaSemana {
  return {
    clave: `s${s.id}`,
    fijaId: null,
    salidaId: s.id,
    fecha: s.fecha,
    hora: horaCorta(s.hora),
    conductorId: s.conductor_id,
    lugarId: s.lugar?.id ?? null,
    toda: s.toda_congregacion ?? false,
    telefono: s.por_telefono ?? false,
    grupos: s.grupos.map((g) => g.id),
    territorios: s.territorios.map((t) => t.numero),
  }
}

/** "grupo 1", "grupos 1-2" o "toda la congregación". */
export function quienes(fila: FilaSemana, grupos: Grupo[]): string {
  if (fila.toda) return 'toda la congregación'
  const elegidos = ordenarGrupos(grupos.filter((g) => fila.grupos.includes(g.id)))
  if (elegidos.length === 0) return 'sin grupos'
  return `${elegidos.length === 1 ? 'grupo' : 'grupos'} ${elegidos.map((g) => grupoCorto(g.nombre)).join('-')}`
}

export function faltaEnFila(f: FilaSemana): string[] {
  const falta: string[] = []
  if (!f.hora) falta.push('hora')
  if (!f.conductorId) falta.push('conductor')
  if (!f.toda && f.grupos.length === 0) falta.push('grupos')
  if (!f.telefono && f.territorios.length === 0) falta.push('territorios')
  if (!f.telefono && f.lugarId == null && !f.lugarNuevo) falta.push('lugar de encuentro')
  return falta
}

/** "4-5", "4, 5" o "4 5" → [4, 5], sin repetir. */
export function leerNumeros(texto: string): number[] {
  return [...new Set((texto.match(/\d+/g) ?? []).map(Number))]
}

// --- Borrador: lo que se va completando queda guardado en el dispositivo --------

type Borrador = { base: string; fila: FilaSemana }[]
const claveBorrador = (usuarioId: string, lunes: string) => `mi-territorio:semana:${usuarioId}:${lunes}`

/** Las filas de una semana nueva, con lo que ya se había completado antes en este dispositivo. */
export function filasNuevas(fijas: SalidaFija[], lunes: string, usuarioId: string): FilaSemana[] {
  let borrador: Borrador = []
  try {
    borrador = (JSON.parse(localStorage.getItem(claveBorrador(usuarioId, lunes)) ?? '[]') as Borrador) ?? []
  } catch {
    // Un borrador que no se puede leer se ignora.
  }
  return fijas.map((f) => {
    const nueva = filaDeFija(f, lunes)
    const guardada = borrador.find((b) => b.fila.fijaId === f.id)
    if (!guardada) return nueva
    if (guardada.base === JSON.stringify(nueva)) return guardada.fila
    // El horario fijo cambió después: manda el nuevo, pero no se pierde lo demás.
    const { conductorId, lugarId, lugarNuevo, territorios, propuesto, sacada } = guardada.fila
    return { ...nueva, conductorId, lugarId, lugarNuevo, territorios, propuesto, sacada }
  })
}

export function guardarBorrador(filas: FilaSemana[], fijas: SalidaFija[], lunes: string, usuarioId: string) {
  const borrador: Borrador = filas.flatMap((fila) => {
    const fija = fijas.find((f) => f.id === fila.fijaId)
    return fija ? [{ base: JSON.stringify(filaDeFija(fija, lunes)), fila }] : []
  })
  try {
    localStorage.setItem(claveBorrador(usuarioId, lunes), JSON.stringify(borrador))
  } catch {
    // Sin lugar: solo no queda el borrador.
  }
}

export function borrarBorrador(lunes: string, usuarioId: string) {
  try {
    localStorage.removeItem(claveBorrador(usuarioId, lunes))
  } catch {
    // Nada que borrar.
  }
}

// --- Base de datos --------------------------------------------------------------

export async function cargarFijas(client: SupabaseClient): Promise<SalidaFija[]> {
  const { data, error } = await client.rpc('salidas_fijas_lista')
  if (error) throw error
  return (data ?? []) as SalidaFija[]
}

export async function guardarFija(
  client: SupabaseClient,
  f: DatosFija,
): Promise<number> {
  const { data, error } = await client.rpc('guardar_salida_fija', {
    p_id: f.id,
    p_dia: f.dia,
    p_hora: f.hora,
    p_toda: f.toda,
    p_telefono: f.telefono,
    p_grupos: f.grupos,
  })
  if (error) throw error
  return data as number
}

export async function borrarFija(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from('salidas_fijas').delete().eq('id', id)
  if (error) throw error
}

/** El id de la semana si ya está armada, o null. */
export async function cargarSemana(client: SupabaseClient, lunes: string): Promise<number | null> {
  const { data, error } = await client.from('semanas').select('id').eq('lunes', lunes).maybeSingle()
  if (error) throw error
  return (data as { id: number } | null)?.id ?? null
}

/** Guarda la semana entera; si a alguna salida le falta algo, la base no guarda ninguna. */
export async function guardarSemana(
  client: SupabaseClient,
  lunes: string,
  filas: FilaSemana[],
  idDeTerritorio: Map<number, number>,
): Promise<void> {
  const { error } = await client.rpc('guardar_semana', {
    p_lunes: lunes,
    p_salidas: filas.map((f) => ({
      fija_id: f.fijaId,
      salida_id: f.salidaId,
      sacada: f.sacada ?? false,
      hora: f.hora,
      conductor_id: f.conductorId || null,
      lugar_id: f.lugarId,
      toda: f.toda,
      telefono: f.telefono,
      grupos: f.grupos,
      territorios: f.territorios.map((n) => idDeTerritorio.get(n)).filter((id) => id != null),
    })),
  })
  if (error) throw error
}

/** Borra la semana con todas sus salidas. */
export async function borrarSemana(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from('semanas').delete().eq('id', id)
  if (error) throw error
}
