import { describe, expect, it } from 'vitest'
import { armarCopia, diasDesde, leerCopia } from './territorios'

const cuadrado = { type: 'Polygon' as const, coordinates: [[[-56.9, -37.1], [-56.899, -37.1], [-56.899, -37.101], [-56.9, -37.1]]] }

describe('copias de territorios', () => {
  it('arma la copia ordenada por número', () => {
    const copia = armarCopia([
      { id: 2, numero: 2, nombre: null, tipo: null, limite: cuadrado },
      { id: 1, numero: 1, nombre: 'Centro', tipo: null, limite: cuadrado },
    ])
    expect(copia.features.map((f) => f.properties.numero)).toEqual([1, 2])
    expect(copia.features[0].properties.nombre).toBe('Centro')
  })

  it('lee la copia exportada desde la app', () => {
    const texto = JSON.stringify(armarCopia([{ id: 1, numero: 1, nombre: null, tipo: null, limite: cuadrado }]))
    expect(leerCopia(texto).cantidad).toBe(1)
  })

  it('lee también la copia bajada como CSV desde el SQL Editor de Supabase', () => {
    const json = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { numero: 7 }, geometry: cuadrado }] })
    const csv = `geojson\n"${json.replaceAll('"', '""')}"\n`
    const { copia, cantidad } = leerCopia(csv)
    expect(cantidad).toBe(1)
    expect((copia.features[0].properties as { numero: number }).numero).toBe(7)
  })

  it('rechaza lo que no es una copia', () => {
    expect(() => leerCopia('{"type":"Feature"}')).toThrow('El archivo no es una copia de territorios.')
    expect(() => leerCopia('{"type":"FeatureCollection","features":[]}')).toThrow('La copia no trae ningún territorio.')
  })
})

describe('ficha y tipos', () => {
  it('la copia guarda el tipo de cada territorio', () => {
    const copia = armarCopia([{ id: 1, numero: 1, nombre: null, tipo: 'Casas', tipo_color: '#16a34a', limite: cuadrado }])
    expect(copia.features[0].properties).toMatchObject({ tipo: 'Casas', tipo_color: '#16a34a' })
  })

  it('cuenta los días desde la última vez que se trabajó', () => {
    expect(diasDesde('2026-12-01', new Date(2026, 11, 21, 23, 30))).toBe(20)
    expect(diasDesde('2026-03-01', new Date(2026, 2, 31))).toBe(30)
  })
})
