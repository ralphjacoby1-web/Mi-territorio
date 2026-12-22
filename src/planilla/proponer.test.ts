import { describe, expect, it } from 'vitest'
import type { Calles } from '../calles/calles'
import { usosDe } from '../historial/historial'
import type { Territorio } from '../mapa/territorios'
import type { Persona, Salida } from '../salidas/salidas'
import { filaDeFija, type FilaSemana } from './planilla'
import { lugarPara, proponerSemana, resumirSemana, sinLoPropuesto, type Contexto } from './proponer'

const LUNES = '2027-01-04'
const LAT = -37.1
/** Metros desde un punto de Pinamar, en grados. */
const grados = (x: number, y: number) => [-56.88 + x / (111_320 * Math.cos((LAT * Math.PI) / 180)), LAT + y / 111_320]
/** Una manzana de 100 m en la columna x y la fila y, con calles de 20 m. */
const t = (numero: number, x: number, y: number, ultima_vez: string | null = null): Territorio => {
  const [a, b] = [x * 120, y * 120]
  return { id: numero * 10, numero, nombre: null, tipo: null, ultima_vez, limite: { type: 'Polygon', coordinates: [[grados(a, b), grados(a + 100, b), grados(a + 100, b + 100), grados(a, b + 100), grados(a, b)]] } }
}
const fila = (id: number, dia: number, hora = '09:30', cambio: Partial<FilaSemana> = {}): FilaSemana => ({
  ...filaDeFija({ id, dia, hora, toda_congregacion: true, por_telefono: false, grupos: [] }, LUNES),
  ...cambio,
})
const salida = (id: number, fecha: string, hora: string, conductor: string, numeros: number[]): Salida => ({
  id,
  fecha,
  hora: `${hora}:00`,
  conductor_id: conductor,
  conductor,
  lugar: null,
  grupos: [],
  territorios: numeros.map((n) => ({ id: n * 10, numero: n })),
})
const conductores: Persona[] = ['juan', 'luis'].map((id) => ({ id, nombre: id, rol: 'conductor' }))
const contexto = (cambio: Partial<Contexto>): Contexto => {
  const cercanas = cambio.cercanas ?? []
  return { territorios: [], lugares: [], calles: null, conductores, cercanas, usos: usosDe(cercanas), bloqueados: new Set(), ...cambio }
}

describe('proponer la semana', () => {
  it('elige territorios pegados, los que hace más que esperan', () => {
    const territorios = [t(1, 0, 0, '2026-12-01'), t(2, 1, 0, '2026-12-01'), t(3, 20, 0, '2026-06-01'), t(4, 21, 0, '2026-06-01'), t(5, 40, 0, '2026-01-10')]
    // El 5 es el que más espera, pero está solo.
    expect(proponerSemana([fila(1, 1)], contexto({ territorios }))[0].territorios).toEqual([3, 4])
  })

  it('no repite en la semana, ni usa los personales o los trabajados hace poco', () => {
    const territorios = [1, 2, 3, 4, 5, 6].map((n) => t(n, n, 0))
    const cercanas = [salida(1, '2026-12-30', '09:30', 'juan', [3])]
    const propuesta = proponerSemana([fila(1, 1, '10:00'), fila(2, 2, '10:00')], contexto({ territorios, cercanas, bloqueados: new Set([6]) }))
    expect(propuesta.flatMap((f) => f.territorios).sort()).toEqual([1, 2])
    const libres = proponerSemana([fila(1, 1, '10:00'), fila(2, 2, '10:00'), fila(3, 3, '10:00'), fila(4, 4, '10:00')], contexto({ territorios, cercanas, bloqueados: new Set([6]) }))
    expect(libres.flatMap((f) => f.territorios).sort()).toEqual([1, 2, 4, 5])
  })

  it('pone al que tuvo ese horario la última vez, y lleva la misma cantidad de territorios', () => {
    const territorios = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => t(n, n, 0))
    const cercanas = [salida(1, '2026-12-21', '09:30', 'luis', [21]), salida(2, '2026-12-28', '09:30', 'juan', [21, 22, 23]), salida(3, '2026-12-29', '09:30', 'baja', [24])]
    const [lunes, martes] = proponerSemana([fila(1, 1), fila(2, 2)], contexto({ territorios, cercanas }))
    expect([lunes.conductorId, lunes.territorios.length]).toEqual(['juan', 3])
    // El del martes ya no está en la lista: queda para elegir.
    expect([martes.conductorId, martes.territorios.length]).toEqual(['', 1])
  })

  it('no toca lo que ya estaba puesto, ni lleva territorios por teléfono', () => {
    const territorios = [1, 2, 3, 4].map((n) => t(n, n, 0))
    const [puesta, telefono] = proponerSemana([fila(1, 1, '09:30', { territorios: [2], conductorId: 'luis', lugarId: 7 }), fila(2, 2, '19:00', { telefono: true })], contexto({ territorios }))
    expect(puesta).toMatchObject({ territorios: [2], conductorId: 'luis', lugarId: 7 })
    expect(puesta.propuesto).toBeUndefined()
    expect(telefono).toMatchObject({ territorios: [], lugarId: null })
  })

  it('al armar otra evita los de antes y conserva lo elegido a mano', () => {
    const territorios = [1, 2, 3, 4, 5, 6].map((n) => t(n, n, 0))
    const primera = proponerSemana([fila(1, 1), fila(2, 2, '09:30', { territorios: [6] })], contexto({ territorios }))
    const antes = primera[0].territorios
    const otra = proponerSemana(sinLoPropuesto(primera), contexto({ territorios }), new Set(antes))
    expect(otra[0].territorios).toHaveLength(2)
    expect(otra[0].territorios.filter((n) => antes.includes(n))).toEqual([])
    expect(otra[1].territorios).toEqual([6])
  })

  it('el lugar es uno guardado si queda cerca; si no, una esquina, que todavía no se guarda', () => {
    const [lng, lat] = grados(230, 110)
    const calles: Calles = { tramos: [], esquinas: [{ a: 'Ayacucho', b: 'Mons', lng, lat }] }
    const territorios = [t(1, 1, 0)]
    const en = (x: number) => ({ id: x, nombre: 'Salón', direccion: null, lng: grados(x, 50)[0], lat: grados(x, 50)[1] })
    expect(lugarPara([1], { territorios, calles, lugares: [en(400), en(900)] })).toEqual({ lugarId: 400, lugarNuevo: undefined })
    expect(lugarPara([1], { territorios, calles, lugares: [en(900)] }).lugarNuevo).toMatchObject({ nombre: 'Ayacucho y Mons' })
    expect(lugarPara([1], { territorios, calles, lugares: [en(900), { ...en(950), nombre: 'Ayacucho y Mons' }] })).toEqual({ lugarId: 950, lugarNuevo: undefined })
    expect(lugarPara([1], { territorios, calles: null, lugares: [en(900)] }).lugarId).toBe(900)
    expect(lugarPara([1], { territorios, calles: null, lugares: [en(5000)] }).lugarId).toBeNull()
  })

  it('cuenta cuántos esperaban hace más de cuatro meses', () => {
    const territorios = [t(1, 0, 0, '2026-08-01'), t(2, 1, 0, '2026-12-01'), t(3, 2, 0)]
    expect(resumirSemana([fila(1, 1, '09:30', { territorios: [1, 2] }), fila(2, 2, '09:30', { territorios: [3] })], territorios)).toEqual({ total: 3, viejos: 1, sinRegistro: 1 })
  })
})
