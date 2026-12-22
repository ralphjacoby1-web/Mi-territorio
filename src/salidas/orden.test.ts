import { describe, expect, it } from 'vitest'
import type { Territorio } from '../mapa/territorios'
import { ordenar } from './orden'

/** Un rectángulo de `ancho` por 100 m, con la esquina en (x, y), en metros desde un punto de Pinamar. */
const LAT = -37.1
const grados = (x: number, y: number) => [-56.88 + x / (111_320 * Math.cos((LAT * Math.PI) / 180)), LAT + y / 111_320]
const t = (numero: number, x: number, y: number, ancho = 100): Territorio => ({
  id: numero * 10,
  numero,
  nombre: null,
  tipo: null,
  limite: { type: 'Polygon', coordinates: [[grados(x, y), grados(x + ancho, y), grados(x + ancho, y + 100), grados(x, y + 100), grados(x, y)]] },
})
const lugar = (x: number, y: number) => ({ lng: grados(x, y)[0], lat: grados(x, y)[1] })
const numeros = (...args: Parameters<typeof ordenar>) => ordenar(...args).map((p) => p.territorio.numero)

describe('en qué orden conviene hacer los territorios', () => {
  const fila = [t(1, 0, 0), t(2, 600, 0), t(3, 300, 0)]

  it('arranca por el más cercano al punto de encuentro y sigue por el más cercano al anterior', () => {
    expect(numeros(fila, lugar(900, 50))).toEqual([2, 3, 1])
    expect(numeros(fila, lugar(-100, 50))).toEqual([1, 3, 2])
    const [primero, segundo] = ordenar(fila, lugar(900, 50))
    expect(primero.metros).toBeCloseTo(200, -1)
    expect(segundo.metros).toBeCloseTo(200, -1)
  })

  it('primero va el que quedó a medias', () => {
    expect(numeros(fila, lugar(900, 50), new Set([10]))).toEqual([1, 3, 2])
  })

  it('si el punto de encuentro está adentro, no hay que caminar', () => {
    expect(ordenar(fila, lugar(350, 50))[0]).toMatchObject({ territorio: { numero: 3 }, metros: 0 })
  })

  it('entre varios pegados sigue por el que tiene el centro más cerca', () => {
    // El 5 toca al 4 por una punta, a 10 m; el 6 está enfrente, a 20 m.
    expect(numeros([t(4, 0, 0, 400), t(5, 410, 0, 400), t(6, 0, 120, 400)], lugar(0, -50))).toEqual([4, 6, 5])
  })

  it('sin punto de encuentro empieza por el número más chico', () => {
    expect(ordenar(fila, null)[0]).toMatchObject({ territorio: { numero: 1 }, metros: null })
    expect(ordenar([], null)).toEqual([])
  })
})
