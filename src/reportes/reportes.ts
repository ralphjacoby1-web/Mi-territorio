import type { SupabaseClient } from '@supabase/supabase-js'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { ordenarGrupos, sumarDias } from '../planilla/planilla'
import { cargarGrupos, cargarPersonales, cargarSalidas, diasEntre, type Grupo, type Salida, type TerritorioPersonal } from '../salidas/salidas'

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
export const TODA = 'Toda la congregación'
export const SIN_TIPO = 'Sin tipo'

export type SemanaArmada = { id: number; lunes: string }

/** Lo que no cambia al elegir otro año. */
export type Base = {
  territorios: Territorio[]
  grupos: Grupo[]
  personales: TerritorioPersonal[]
  semanas: SemanaArmada[]
  /** El primer año con algo cargado. */
  primerAnio: number
}

const anioDe = (fecha: string) => Number(fecha.slice(0, 4))
export const mesDe = (fecha: string) => Number(fecha.slice(5, 7))

export async function cargarBase(client: SupabaseClient, hoy: string): Promise<Base> {
  const [territorios, grupos, personales, semanas, primera] = await Promise.all([
    cargarTerritorios(client),
    cargarGrupos(client),
    cargarPersonales(client, true),
    client.from('semanas').select('id, lunes').order('lunes', { ascending: false }),
    client.from('salidas').select('fecha').order('fecha').limit(1),
  ])
  if (semanas.error) throw semanas.error
  if (primera.error) throw primera.error
  const lista = (semanas.data ?? []) as SemanaArmada[]
  const fechas = [hoy, ...lista.map((s) => s.lunes), ...((primera.data ?? []) as { fecha: string }[]).map((s) => s.fecha), ...personales.map((p) => p.fecha_entrega)]
  return { territorios, grupos, personales, semanas: lista, primerAnio: Math.min(...fechas.map(anioDe)) }
}

/**
 * Las salidas del año y las del anterior, que hacen falta para saber cuánto esperaba cada territorio en enero.
 * Va de a medio año porque la base devuelve hasta 1000 filas por consulta. La última semana puede terminar en enero.
 */
export async function cargarSalidasDelAnio(client: SupabaseClient, anio: number): Promise<Salida[]> {
  const tramos = [anio - 1, anio].flatMap((a) => [
    { desde: `${a}-01-01`, hasta: `${a}-06-30` },
    { desde: `${a}-07-01`, hasta: a === anio ? sumarDias(`${a}-12-31`, 6) : `${a}-12-31` },
  ])
  return (await Promise.all(tramos.map((t) => cargarSalidas(client, t)))).flat()
}

// --- Historial ----------------------------------------------------------------

/** Un territorio trabajado en una salida: una fila del historial. */
export type Registro = {
  clave: string
  fecha: string
  hora: string
  numero: number
  tipo: string
  conductor: string
  grupos: string[]
  lugar: string
  cerrada: boolean
}

/** Con la misma regla que la ficha del territorio: lo cerrado, y lo que ya pasó aunque nadie lo haya cerrado. */
export function registrosDe(salidas: Salida[], territorios: Territorio[], hoy: string): Registro[] {
  const tipos = new Map(territorios.map((t) => [t.id, t.tipo]))
  return salidas
    .filter((s) => !s.por_telefono && (s.cerrada || s.fecha < hoy))
    .flatMap((s) =>
      s.territorios
        .filter((t) => t.trabajado !== false)
        .map((t) => ({
          clave: `${s.id}-${t.id}`,
          fecha: s.fecha,
          hora: s.hora,
          numero: t.numero,
          tipo: tipos.get(t.id) ?? SIN_TIPO,
          conductor: s.conductor,
          grupos: s.toda_congregacion ? [TODA] : ordenarGrupos(s.grupos).map((g) => g.nombre),
          lugar: s.lugar?.nombre ?? '',
          cerrada: Boolean(s.cerrada),
        })),
    )
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.hora.localeCompare(a.hora) || a.numero - b.numero)
}

export const delAnio = (registros: Registro[], anio: number) => registros.filter((r) => anioDe(r.fecha) === anio)

export type Filtros = { mes: number | null; territorio: number | null; conductor: string; grupo: string; tipo: string; sinCerrar: boolean }

/** "sin": un gráfico no se filtra por lo que él mismo elige, así se puede cambiar de barra. */
export function filtrar(registros: Registro[], f: Filtros, sin?: keyof Filtros): Registro[] {
  return registros.filter(
    (r) =>
      (sin === 'mes' || f.mes == null || mesDe(r.fecha) === f.mes) &&
      (f.territorio == null || r.numero === f.territorio) &&
      (sin === 'conductor' || !f.conductor || r.conductor === f.conductor) &&
      (sin === 'grupo' || !f.grupo || r.grupos.includes(f.grupo)) &&
      (!f.tipo || r.tipo === f.tipo) &&
      (!f.sinCerrar || !r.cerrada),
  )
}

/** Cuántas veces aparece cada nombre, de mayor a menor. */
export function contar(nombres: string[]): { nombre: string; cantidad: number }[] {
  const cuenta = new Map<string, number>()
  for (const n of nombres) cuenta.set(n, (cuenta.get(n) ?? 0) + 1)
  return [...cuenta].map(([nombre, cantidad]) => ({ nombre, cantidad })).sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
}

/** Los territorios personales que alguien tuvo en algún momento del año. */
export function personalesDelAnio(personales: TerritorioPersonal[], anio: number): TerritorioPersonal[] {
  return personales
    .filter((p) => anioDe(p.fecha_entrega) <= anio && (!p.fecha_devolucion || anioDe(p.fecha_devolucion) >= anio))
    .sort((a, b) => b.fecha_entrega.localeCompare(a.fecha_entrega) || a.numero - b.numero)
}

// --- El año --------------------------------------------------------------------

/** Del más reciente (0) al que más espera (4). */
export function nivelDe(dias: number): number {
  return [45, 91, 122, 183].filter((limite) => dias >= limite).length
}

/** Último día del mes (1 a 12). */
function finDeMes(anio: number, mes: number): string {
  return new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10)
}

/** Por número, la última vez que se trabajó cada territorio hasta esa fecha. */
export function ultimasVeces(registros: Registro[], hasta: string): Map<number, string> {
  const ultimas = new Map<number, string>()
  for (const r of registros) if (r.fecha <= hasta && r.fecha > (ultimas.get(r.numero) ?? '')) ultimas.set(r.numero, r.fecha)
  return ultimas
}

export type MesDelAnio = {
  mes: number
  /** Todavía no llegó. */
  futuro: boolean
  /** Territorios distintos trabajados en el mes. */
  hechos: number
  /** Por número de territorio, cuánto esperaba al terminar el mes. Sin registro no está. */
  niveles: Map<number, number>
}

export function mesesDe(registros: Registro[], territorios: Territorio[], anio: number, hoy: string, primerAnio: number): MesDelAnio[] {
  const existen = new Set(territorios.map((t) => t.numero))
  return MESES.map((_, i) => {
    const mes = i + 1
    const inicio = `${anio}-${String(mes).padStart(2, '0')}-01`
    if (inicio > hoy) return { mes, futuro: true, hechos: 0, niveles: new Map() }
    const fin = finDeMes(anio, mes) < hoy ? finDeMes(anio, mes) : hoy
    const ultimas = ultimasVeces(registros, fin)
    const niveles = new Map<number, number>()
    for (const n of existen) {
      const ultima = ultimas.get(n)
      if (ultima) niveles.set(n, nivelDe(diasEntre(ultima, fin)))
      // Con más de un año entero de datos antes, si no aparece es que hace mucho que espera.
      else if (primerAnio < anio - 1) niveles.set(n, 4)
    }
    const hechos = new Set(registros.filter((r) => r.fecha >= inicio && r.fecha <= fin && existen.has(r.numero)).map((r) => r.numero)).size
    return { mes, futuro: false, hechos, niveles }
  })
}

export type Espera = { numero: number; dias: number }

/** Los que más esperan al terminar el año (o hoy), sin contar los que tiene alguien como personal. */
export function losQueEsperan(registros: Registro[], base: Pick<Base, 'territorios' | 'personales'>, anio: number, hoy: string): { esperan: Espera[]; sinRegistro: number } {
  const actual = anio === anioDe(hoy)
  const hasta = actual ? hoy : `${anio}-12-31`
  const ultimas = ultimasVeces(registros, hasta)
  const conDuenio = new Set(base.personales.filter((p) => p.fecha_entrega <= hasta && (!p.fecha_devolucion || p.fecha_devolucion > hasta)).map((p) => p.numero))
  const libres = base.territorios.filter((t) => !conDuenio.has(t.numero))
  const esperan: Espera[] = []
  for (const t of libres) {
    const ultima = (actual && t.ultima_vez) || ultimas.get(t.numero)
    if (ultima) esperan.push({ numero: t.numero, dias: diasEntre(ultima, hasta) })
  }
  return { esperan: esperan.sort((a, b) => b.dias - a.dias || a.numero - b.numero), sinRegistro: libres.length - esperan.length }
}

export function textoEspera(dias: number): string {
  if (dias <= 0) return 'hoy'
  if (dias < 60) return `${dias} ${dias === 1 ? 'día' : 'días'}`
  return `${Math.floor(dias / 30.44)} meses`
}

// --- Planillas -------------------------------------------------------------------

/** Las semanas del año por mes (el del lunes), de la más nueva a la más vieja. */
export function planillasPorMes(semanas: SemanaArmada[], anio: number): { mes: number; semanas: SemanaArmada[] }[] {
  const meses = new Map<number, SemanaArmada[]>()
  for (const s of [...semanas].sort((a, b) => b.lunes.localeCompare(a.lunes))) {
    if (anioDe(s.lunes) !== anio) continue
    meses.set(mesDe(s.lunes), [...(meses.get(mesDe(s.lunes)) ?? []), s])
  }
  return [...meses].map(([mes, lista]) => ({ mes, semanas: lista }))
}

export function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

/** 5/3/2026, para las tablas de personales y el Excel. */
export function fechaNumeros(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  return `${d}/${m}/${a}`
}
