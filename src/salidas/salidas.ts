import type { SupabaseClient } from '@supabase/supabase-js'

export type Lugar = { id: number; nombre: string; direccion: string | null; lat: number | null; lng: number | null }
export type Grupo = { id: number; nombre: string }
export type Persona = { id: string; nombre: string; rol: 'encargado' | 'conductor' }

export type Salida = {
  id: number
  /** AAAA-MM-DD */
  fecha: string
  /** HH:MM o HH:MM:SS */
  hora: string
  conductor_id: string
  conductor: string
  lugar: Lugar | null
  grupos: Grupo[]
  /** trabajado: null hasta que se cierra la salida. */
  territorios: { id: number; numero: number; trabajado?: boolean | null }[]
  /** La semana de la que forma parte, si se armó desde la planilla. */
  semana_id?: number | null
  toda_congregacion?: boolean
  /** Por teléfono (Zoom): sin lugar de encuentro ni territorios. */
  por_telefono?: boolean
  /** Ya se hizo y quedó en el historial. */
  cerrada?: boolean
}

/** Si lleva territorios: las de por teléfono no, y por eso no se cierran. */
export const llevaTerritorios = (s: Salida) => !s.por_telefono && s.territorios.length > 0

export type DatosSalida = {
  id: number
  fecha: string
  hora: string
  conductorId: string
  lugarId: number | null
  grupos: number[]
  /** Ids de los territorios (no el número). */
  territorios: number[]
}

export type TerritorioPersonal = {
  territorio_id: number
  numero: number
  /** El nombre de quien lo tiene. Es solo un texto: no hay una lista de publicadores. */
  publicador: string
  fecha_entrega: string
  fecha_devolucion: string | null
}

/** La fecha de hoy en el celular (no en el servidor, que está en otro huso horario), AAAA-MM-DD. */
export function hoyLocal(hoy = new Date()): string {
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`
}

export function horaCorta(hora: string): string {
  return hora.slice(0, 5)
}

/** "9:30", como se dice. */
export const horaSinCero = (hora: string) => horaCorta(hora).replace(/^0/, '')

/** Para donde hay poco lugar: "Hoy", o "jue 24 dic". */
export function fechaCorta(fecha: string, hoy = new Date()): string {
  if (fecha === hoyLocal(hoy)) return 'Hoy'
  const [a, m, d] = fecha.split('-').map(Number)
  const dia = new Date(a, m - 1, d)
  const palabra = (o: Intl.DateTimeFormatOptions) => dia.toLocaleDateString('es-AR', o).replace('.', '')
  return `${palabra({ weekday: 'short' })} ${d} ${palabra({ month: 'short' })}`
}

/** "jueves 24 de diciembre", con "Hoy" o "Mañana" adelante cuando corresponde. */
export function fechaDeSalida(fecha: string, hoy = new Date()): string {
  const [a, m, d] = fecha.split('-').map(Number)
  const dia = new Date(a, m - 1, d)
  const semana = dia.toLocaleDateString('es-AR', { weekday: 'long' })
  const texto = `${semana} ${d} de ${dia.toLocaleDateString('es-AR', { month: 'long' })}`
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  const diferencia = Math.round((dia.getTime() - base.getTime()) / 86_400_000)
  if (diferencia === 0) return `Hoy, ${texto}`
  if (diferencia === 1) return `Mañana, ${texto}`
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** Para el medio de una frase: "hoy", "mañana" o "el jueves 24". */
export function diaEnFrase(fecha: string, hoy = new Date()): string {
  const dia = diaCorto(fecha, hoy).toLowerCase()
  return /\d/.test(dia) ? `el ${dia}` : dia
}

/** "Hoy", "Mañana", "Ayer" o "Jueves 24". */
export function diaCorto(fecha: string, hoy = new Date()): string {
  const cerca = { '-1': 'Ayer', '0': 'Hoy', '1': 'Mañana' }[String(diasEntre(hoyLocal(hoy), fecha))]
  if (cerca) return cerca
  const [a, m, d] = fecha.split('-').map(Number)
  const dia = new Date(a, m - 1, d).toLocaleDateString('es-AR', { weekday: 'long' })
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} ${d}`
}

/** "28 de diciembre". */
export function diaYMes(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })
}

/** Dónde se juntan, para un renglón. */
export const dondeEs = (s: Salida) => (s.por_telefono ? 'Por Zoom' : (s.lugar?.nombre ?? 'Sin lugar todavía'))

/** "con el grupo 3", "con los grupos 1 y 2", "con toda la congregación". Vacío si no lleva grupos. */
export function conQuien(s: Salida): string {
  if (s.toda_congregacion) return 'con toda la congregación'
  if (s.grupos.length === 0) return ''
  const numeros = s.grupos.map((g) => /^grupo (\d+)$/i.exec(g.nombre)?.[1])
  if (numeros.every(Boolean)) return numeros.length === 1 ? `con el grupo ${numeros[0]}` : `con los grupos ${listaDe(numeros as string[])}`
  return `con ${listaDe(s.grupos.map((g) => g.nombre))}`
}

/** "Juan Pérez" es JP. */
export function iniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/)
  return [palabras[0], palabras.length > 1 ? palabras[palabras.length - 1] : ''].map((p) => p.charAt(0).toUpperCase()).join('')
}

/** "63", "63 y 70", "63, 70 y 71". */
export function listaDe(cosas: (string | number)[]): string {
  return cosas.length < 2 ? cosas.join('') : `${cosas.slice(0, -1).join(', ')} y ${cosas[cosas.length - 1]}`
}

export async function cargarSalidas(
  client: SupabaseClient,
  { desde = hoyLocal(), hasta = null, soloMias = false }: { desde?: string | null; hasta?: string | null; soloMias?: boolean } = {},
): Promise<Salida[]> {
  const { data, error } = await client.rpc('salidas_lista', { p_desde: desde, p_hasta: hasta, p_solo_mias: soloMias })
  if (error) throw error
  return (data ?? []) as Salida[]
}

export async function guardarSalida(client: SupabaseClient, s: DatosSalida): Promise<number> {
  const { data, error } = await client.rpc('guardar_salida', {
    p_id: s.id,
    p_fecha: s.fecha,
    p_hora: s.hora,
    p_conductor: s.conductorId,
    p_lugar: s.lugarId,
    p_grupos: s.grupos,
    p_territorios: s.territorios,
  })
  if (error) throw error
  return data as number
}

/** El conductor cambia dónde se juntan en una salida suya. La base le avisa al encargado. */
export async function cambiarLugarDeSalida(client: SupabaseClient, salidaId: number, lugarId: number): Promise<void> {
  const { data, error } = await client.from('salidas').update({ lugar_encuentro_id: lugarId }).eq('id', salidaId).select('id')
  if (error) throw error
  // Si el encargado la borró o se la pasó a otro, no se cambia ninguna fila.
  if (!data?.length) throw new Error('Esta salida ya no está a tu cargo. Volvé a abrir "Mis salidas" para ver cómo quedó.')
}

export async function borrarSalida(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from('salidas').delete().eq('id', id)
  if (error) throw error
}

export async function cargarLugares(client: SupabaseClient): Promise<Lugar[]> {
  const { data, error } = await client.rpc('lugares_encuentro_mapa')
  if (error) throw error
  return (data ?? []) as Lugar[]
}

export async function guardarLugar(
  client: SupabaseClient,
  lugar: { id: number | null; nombre: string; direccion: string; lat: number; lng: number },
): Promise<number> {
  const { data, error } = await client.rpc('guardar_lugar_encuentro', {
    p_id: lugar.id,
    p_nombre: lugar.nombre,
    p_direccion: lugar.direccion,
    p_lat: lugar.lat,
    p_lng: lugar.lng,
  })
  if (error) throw error
  return data as number
}

export async function cargarGrupos(client: SupabaseClient): Promise<Grupo[]> {
  const { data, error } = await client.from('grupos').select('id, nombre').order('nombre')
  if (error) throw error
  return (data ?? []) as Grupo[]
}

export async function crearGrupo(client: SupabaseClient, nombre: string): Promise<Grupo> {
  const { data, error } = await client.from('grupos').insert({ nombre: nombre.trim() }).select('id, nombre').single()
  if (error) {
    if (error.code === '23505') throw new Error(`Ya hay un grupo que se llama "${nombre.trim()}".`)
    if (error.code === '23514') throw new Error('Escribí un nombre para el grupo.')
    throw error
  }
  return data as Grupo
}

export async function cambiarNombreGrupo(client: SupabaseClient, id: number, nombre: string): Promise<void> {
  const { error } = await client.from('grupos').update({ nombre: nombre.trim() }).eq('id', id)
  if (error?.code === '23505') throw new Error(`Ya hay un grupo que se llama "${nombre.trim()}".`)
  if (error) throw error
}

/** Si el grupo ya se usó en alguna salida, la base no lo deja borrar y lo explica. */
export async function borrarGrupo(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from('grupos').delete().eq('id', id)
  if (error) throw error
}

/** Los que pueden conducir una salida: los usuarios activos de la congregación. */
export async function cargarConductores(client: SupabaseClient): Promise<Persona[]> {
  const { data, error } = await client.from('usuarios').select('id, nombre, rol').eq('activo', true).order('nombre')
  if (error) throw error
  return (data ?? []) as Persona[]
}

/** Los que están entregados ahora los ve toda la congregación; los devueltos, solo el encargado. */
export async function cargarPersonales(client: SupabaseClient, conDevueltos = false): Promise<TerritorioPersonal[]> {
  const { data, error } = await client.rpc('territorios_personales', { p_con_devueltos: conDevueltos })
  if (error) throw error
  return (data ?? []) as TerritorioPersonal[]
}

export async function entregarPersonal(client: SupabaseClient, numero: number, nombre: string, fecha: string): Promise<void> {
  const { error } = await client.rpc('entregar_territorio_personal', { p_numero: numero, p_nombre: nombre.trim(), p_fecha: fecha })
  if (error) throw error
}

export async function devolverPersonal(client: SupabaseClient, numero: number, fecha: string): Promise<void> {
  const { error } = await client.rpc('devolver_territorio_personal', { p_numero: numero, p_fecha: fecha })
  if (error) throw error
}

/** Los que tiene alguien ahora, por número. */
export function personalesAbiertos(personales: TerritorioPersonal[]): Map<number, TerritorioPersonal> {
  return new Map(personales.filter((p) => !p.fecha_devolucion).map((p) => [p.numero, p]))
}

export function textoBloqueado(p: TerritorioPersonal): string {
  return `El ${p.numero} es el territorio personal de ${p.publicador}: está bloqueado para las salidas.`
}

/** El mensaje de un error de la base, para mostrarlo tal cual (las funciones ya los escriben en castellano). */
export function textoDeError(err: unknown, porDefecto = 'No se pudo guardar. Revisá la conexión y probá de nuevo.'): string {
  if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string' && err.message) {
    const m = err.message
    if (/failed to fetch|network/i.test(m)) return 'No hay conexión. Probá de nuevo en un rato.'
    return m
  }
  return porDefecto
}

const CLAVE_MIS_SALIDAS = 'mi-territorio:mis-salidas'

/** Guarda "Mis salidas" para poder verlas sin internet. */
export function guardarMisSalidas(usuarioId: string, salidas: Salida[]) {
  try {
    localStorage.setItem(CLAVE_MIS_SALIDAS, JSON.stringify({ usuarioId, salidas }))
  } catch {
    // Sin lugar: solo no quedan para ver sin internet.
  }
}

export function leerMisSalidas(usuarioId: string): Salida[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_MIS_SALIDAS) ?? 'null') as { usuarioId: string; salidas: Salida[] } | null
    return v?.usuarioId === usuarioId ? v.salidas : null
  } catch {
    return null
  }
}

/** Días entre dos fechas AAAA-MM-DD. */
export function diasEntre(desde: string, hasta: string): number {
  const a = desde.split('-').map(Number)
  const b = hasta.split('-').map(Number)
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86_400_000)
}
