import { describe, expect, it } from 'vitest'
import type { Registro } from '../reportes/reportes'
import { contorno } from './contorno'
import type { Territorio } from './territorios'
import { cuantosEsperan, pintar, semanasConDatos, ultimasAl } from './vistas'

const HOY = '2026-12-22'
const t = (numero: number, mas: Partial<Territorio> = {}): Territorio => ({ id: numero, numero, nombre: null, tipo: null, limite: { type: 'Polygon', coordinates: [[]] }, ...mas })
const registro = (numero: number, fecha: string) => ({ numero, fecha }) as Registro
const base = { vista: 'normal' as const, personal: false, elegido: false, enSemana: false, fecha: HOY }

describe('Vistas del mapa', () => {
  it('un territorio personal va en rojo en todas las vistas', () => {
    for (const vista of ['normal', 'tipos', 'semana', 'calor'] as const)
      expect(pintar(t(1), { ...base, vista, personal: true, enSemana: true, ultima: '2026-01-01' }).relleno).toBe('var(--personal)')
  })

  it('en calor, lo que nunca se trabajó queda sin pintar en lugar de parecer el que más espera', () => {
    expect(pintar(t(1), { ...base, vista: 'calor' }).relleno).toBe('var(--territorio)')
    expect(pintar(t(1), { ...base, vista: 'calor', ultima: '2026-12-20' }).relleno).toBe('var(--calor-0)')
    expect(pintar(t(1), { ...base, vista: 'calor', ultima: '2026-01-20' }).relleno).toBe('var(--calor-4)')
  })

  it('mirando para atrás solo cuenta lo que ya se había trabajado en esa fecha', () => {
    const registros = [registro(1, '2026-12-01'), registro(1, '2026-03-01'), registro(2, '2026-09-10')]
    const territorios = [t(1, { ultima_vez: '2026-12-01' }), t(2, { ultima_vez: '2026-09-10' }), t(3)]
    expect([...ultimasAl(registros, territorios, '2026-08-01')]).toEqual([[1, '2026-03-01']])
    expect(cuantosEsperan(ultimasAl(registros, territorios, '2026-08-01'), territorios, new Map(), '2026-08-01')).toEqual({ esperan: 1, sinRegistro: 2 })
    // Los personales no esperan.
    expect(cuantosEsperan(ultimasAl(registros, territorios, '2026-08-01'), territorios, new Map([[1, 'Marta']]), '2026-08-01').esperan).toBe(0)
  })

  it('se puede ir para atrás hasta el primer registro, y como mucho un año', () => {
    expect(semanasConDatos([], HOY)).toBe(0)
    expect(semanasConDatos([registro(1, '2026-12-01')], HOY)).toBe(3)
    expect(semanasConDatos([registro(1, '2024-12-01')], HOY)).toBe(52)
  })

  it('el dibujo del territorio entra justo en su cuadrado', () => {
    const d = contorno({ type: 'Polygon', coordinates: [[[-56.9, -37.1], [-56.88, -37.1], [-56.88, -37.11], [-56.9, -37.1]]] }, 100)
    const numeros = d.match(/[\d.]+/g)!.map(Number)
    expect(Math.min(...numeros)).toBe(0)
    expect(Math.max(...numeros)).toBe(100)
  })
})
