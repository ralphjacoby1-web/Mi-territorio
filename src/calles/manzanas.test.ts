import type { FeatureCollection, Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'
import datosManzanas from '../../public/datos/manzanas-norte-pinamar.json?raw'
import datosTerritorios from '../../supabase/datos/territorios-norte-pinamar.geojson?raw'
import { leerRed, manzanasDeTerritorio, mismoPunto, type ArchivoManzanas } from './manzanas'

const red = leerRed(JSON.parse(datosManzanas) as ArchivoManzanas)
const territorios = (JSON.parse(datosTerritorios) as FeatureCollection<Polygon>).features

describe('manzanas de Norte Pinamar', () => {
  it('cada manzana es un contorno cerrado, con sus lados uno detrás del otro', () => {
    expect(red.manzanas.length).toBeGreaterThan(1500)
    for (const m of red.manzanas) {
      expect(mismoPunto(m.contorno[0], m.contorno.at(-1)!)).toBe(true)
      m.cuadras.forEach((c, i) => expect(mismoPunto(c.linea.at(-1)!, m.cuadras[(i + 1) % m.cuadras.length].linea[0])).toBe(true))
    }
  })

  it('las claves no se repiten', () => {
    expect(new Set(red.manzanas.map((m) => m.clave)).size).toBe(red.manzanas.length)
    for (const m of red.manzanas) expect(new Set(m.cuadras.map((c) => c.clave)).size).toBe(m.cuadras.length)
  })

  it('todos los territorios tienen cuadras para marcar, y ninguna manzana entera queda en dos', () => {
    const veces = new Map<string, number>()
    for (const t of territorios) {
      const manzanas = manzanasDeTerritorio(t.geometry, red)
      expect(manzanas.flatMap((m) => m.cuadras).length, `territorio ${t.properties?.numero}`).toBeGreaterThan(0)
      for (const m of manzanas) {
        expect(new Set(m.cuadras.map((c) => c.clave)).size).toBe(m.cuadras.length)
        if (m.clave !== 'resto') veces.set(m.clave, (veces.get(m.clave) ?? 0) + 1)
      }
    }
    expect([...veces.values()].filter((n) => n > 1)).toEqual([])
  })

  it('un límite corrido unos metros da las mismas manzanas', () => {
    const t = territorios.find((f) => f.properties?.numero === 20)!
    const corrido: Polygon = { type: 'Polygon', coordinates: t.geometry.coordinates.map((a) => a.map(([x, y]) => [x + 0.00008, y - 0.00006])) }
    const claves = (p: Polygon) => manzanasDeTerritorio(p, red).map((m) => m.clave)
    expect(claves(corrido)).toEqual(claves(t.geometry))
  })
})
