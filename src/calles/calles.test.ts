import type { Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'
import { callesDeTerritorio, esquinasRecomendadas, leerCalles } from './calles'

// Dos manzanas de unos 100 m, una al lado de la otra (coordenadas × 100.000).
//   Norte ───────────
//   |  A  Medio  B  |
//   Sur ─────────────
const [x0, x1, x2, y0, y1] = [-5686000, -5685888, -5685776, -3710000, -3709910]
const calles = leerCalles({
  nombres: ['Norte', 'Avenida Sur', 'Oeste', 'Medio', 'Este', 'Lejos'],
  calles: [
    [0, [x0, y1, x1, y1, x2, y1]],
    [1, [x0, y0, x2, y0]],
    [2, [x0, y0, x0, y1]],
    [3, [x1, y0, x1, y1]],
    [4, [x2, y0, x2, y1]],
    [5, [x2 + 3000, y0, x2 + 3000, y1]],
  ],
  esquinas: [
    [0, 2, x0, y1],
    [0, 3, x1, y1],
    [1, 3, x1, y0],
    [1, 4, x2, y0],
    [0, 5, x2 + 3000, y1],
  ],
})
const caja = (a: number, b: number): Polygon => ({
  type: 'Polygon',
  coordinates: [[[a, y0], [b, y0], [b, y1], [a, y1], [a, y0]].map(([x, y]) => [x / 1e5, y / 1e5])],
})

describe('calles de un territorio', () => {
  it('separa las del borde de las de adentro y no trae las que solo se cruzan', () => {
    expect(callesDeTerritorio(caja(x0, x2), calles)).toEqual({ borde: ['Avenida Sur', 'Este', 'Norte', 'Oeste'], dentro: ['Medio'] })
    expect(callesDeTerritorio(caja(x0, x1), calles)).toEqual({ borde: ['Avenida Sur', 'Medio', 'Norte', 'Oeste'], dentro: [] })
  })
})

describe('esquinas recomendadas', () => {
  it('pone primero las que tocan todos los territorios, y las de avenida', () => {
    const nombres = esquinasRecomendadas([caja(x0, x1), caja(x1, x2)], calles).map((e) => e.nombre)
    expect(nombres.slice(0, 2)).toEqual(['Av. Sur y Medio', 'Norte y Medio'])
    expect(nombres).not.toContain('Norte y Lejos')
  })
  it('sin territorios no recomienda nada', () => {
    expect(esquinasRecomendadas([], calles)).toEqual([])
  })
})
