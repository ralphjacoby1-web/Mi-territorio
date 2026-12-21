import { describe, expect, it } from 'vitest'
import type { Territorio } from '../mapa/territorios'
import type { Salida } from '../salidas/salidas'
import { alternativas, sePuedeCerrar, textoReciente, usoReciente, usosDe, type Uso } from './historial'

const uso = (fecha: string, hora: string, ...territorios: number[]): Uso => ({ fecha, hora, conductor: 'Juan', territorios })
const territorio = (numero: number, x: number, extra: Partial<Territorio> = {}): Territorio => ({
  id: numero * 10,
  numero,
  nombre: null,
  tipo: 'Casas',
  tipo_id: 1,
  limite: { type: 'Polygon', coordinates: [[[x, -37], [x + 0.001, -37], [x + 0.001, -37.001], [x, -37]]] },
  ...extra,
})
const salida: Salida = {
  id: 1,
  fecha: '2026-12-10',
  hora: '09:30:00',
  conductor_id: 'u',
  conductor: 'Juan',
  lugar: null,
  grupos: [],
  territorios: [{ id: 40, numero: 4 }],
}

describe('aviso de territorios recientes', () => {
  it('en la misma franja avisa hasta 13 días, aunque no sea la hora exacta', () => {
    const usos = [uso('2026-12-10', '09:30', 4)]
    expect(usoReciente(4, '2026-12-23', '11:00', usos)).not.toBeNull()
    expect(usoReciente(4, '2026-12-24', '09:30', usos)).toBeNull()
  })

  it('en la otra franja avisa hasta 6 días', () => {
    const usos = [uso('2026-12-10', '09:30', 4)]
    expect(usoReciente(4, '2026-12-16', '17:00', usos)).not.toBeNull()
    expect(usoReciente(4, '2026-12-17', '17:00', usos)).toBeNull()
    expect(usoReciente(5, '2026-12-11', '09:30', usos)).toBeNull()
  })

  it('también mira las salidas programadas después y elige la más cercana', () => {
    const usos = [uso('2026-12-10', '09:30', 4), uso('2026-12-22', '09:30', 4)]
    expect(usoReciente(4, '2026-12-20', '09:30', usos)?.fecha).toBe('2026-12-22')
  })

  it('un territorio que no se llegó a trabajar no cuenta', () => {
    const cerrada = { ...salida, cerrada: true, territorios: [{ id: 40, numero: 4, trabajado: false }, { id: 50, numero: 5, trabajado: true }] }
    expect(usosDe([cerrada])[0].territorios).toEqual([5])
  })

  it('dice cuándo se trabajó o para cuándo está', () => {
    expect(textoReciente({ numero: 4, uso: uso('2026-12-10', '09:30') }, '2026-12-15', '2026-12-14')).toBe(
      'El 4 se trabajó el jueves 10/12 a la mañana, 5 días antes (salida de Juan).',
    )
    expect(textoReciente({ numero: 4, uso: uso('2026-12-16', '17:00') }, '2026-12-15', '2026-12-14')).toBe(
      'El 4 ya está en la salida del miércoles 16/12 a la tarde de Juan, 1 día después.',
    )
  })

  it('recomienda del mismo tipo, los que hace más que no se trabajan y a igual fecha los más cercanos', () => {
    const lista = [
      territorio(4, -56.9),
      territorio(5, -56.8, { ultima_vez: '2026-08-01' }),
      territorio(6, -56.5),
      territorio(7, -56.89),
      territorio(8, -56.899, { tipo: 'Edificios', tipo_id: 2 }),
      territorio(9, -56.9, { ultima_vez: '2026-12-12' }),
      territorio(10, -56.9),
    ]
    const usos = [uso('2026-12-10', '09:30', 4), uso('2026-12-12', '09:30', 9)]
    expect(alternativas(4, '2026-12-15', '09:30', lista, usos, [4, 10]).map((t) => t.numero)).toEqual([7, 6, 5])
  })

  it('una salida se puede cerrar desde que empezó, y una por teléfono no', () => {
    expect(sePuedeCerrar(salida, new Date(2026, 11, 10, 9, 0))).toBe(false)
    expect(sePuedeCerrar(salida, new Date(2026, 11, 10, 9, 30))).toBe(true)
    expect(sePuedeCerrar({ ...salida, por_telefono: true }, new Date(2026, 11, 11))).toBe(false)
    expect(sePuedeCerrar({ ...salida, cerrada: true }, new Date(2026, 11, 11))).toBe(false)
  })
})
