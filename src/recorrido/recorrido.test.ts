import type { FeatureCollection, Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'
import datosManzanas from '../../public/datos/manzanas-norte-pinamar.json?raw'
import datosTerritorios from '../../supabase/datos/territorios-norte-pinamar.geojson?raw'
import { clavesDe } from '../avance/avance'
import { largoDe, leerRed, manzanasDeTerritorio, metrosEntre, mismoPunto, type ArchivoManzanas } from '../calles/manzanas'
import { armarRecorrido, minutosDe } from './recorrido'

const red = leerRed(JSON.parse(datosManzanas) as ArchivoManzanas)
const territorios = (JSON.parse(datosTerritorios) as FeatureCollection<Polygon>).features
const manzanasDel = (numero: number) => manzanasDeTerritorio(territorios.find((t) => t.properties?.numero === numero)!.geometry, red)
const sinHacer = { hechas: new Set<string>(), desde: null }

describe('armarRecorrido', () => {
  it('en los 134 territorios pasa por todas las cuadras, sin cortes y sin repetir de más', () => {
    let total = 0
    let necesario = 0
    for (const t of territorios) {
      const manzanas = manzanasDeTerritorio(t.geometry, red)
      const r = armarRecorrido(manzanas, red, sinHacer)
      expect(r, `territorio ${t.properties?.numero}`).not.toBeNull()
      const linea = r!.pasos.flatMap((p) => p.linea)
      r!.pasos.forEach((p, i) => i > 0 && expect(mismoPunto(r!.pasos[i - 1].linea.at(-1)!, p.linea[0])).toBe(true))
      const pisados = new Set(linea.map((p) => p.join()))
      const tramos = new Set(manzanas.flatMap((m) => m.cuadras.flatMap((c) => c.tramos)))
      for (const i of tramos) for (const p of red.tramos[i].puntos) expect(pisados.has(p.join())).toBe(true)
      const largo = [...tramos].reduce((s, i) => s + largoDe(red.tramos[i].puntos), 0)
      expect(r!.metros - r!.metrosDePaso).toBeCloseTo(largo, 0)
      total += r!.metros
      necesario += largo
    }
    expect(total / necesario).toBeLessThan(1.35)
  })

  it('arranca en el lugar de encuentro si se llega a pie', () => {
    const manzanas = manzanasDel(20)
    const [lng, lat] = manzanas[0].contorno[0]
    const desde = { lat: lat + 0.004, lng }
    const cerca = armarRecorrido(manzanas, red, { ...sinHacer, desde })!
    expect(metrosEntre(cerca.pasos[0].linea[0], [desde.lng, desde.lat])).toBeLessThan(150)
    expect(cerca.pasos[0].dePaso).toBe(true)
    const lejos = armarRecorrido(manzanas, red, { ...sinHacer, desde: { lat: lat + 0.05, lng } })!
    expect(lejos.pasos[0].dePaso).toBe(false)
  })

  it('primero va por las cuadras que faltaron la vez anterior', () => {
    const manzanas = manzanasDel(21)
    const primero = new Set(clavesDe([manzanas.at(-1)!]))
    const urgentes = new Set(manzanas.at(-1)!.cuadras.flatMap((c) => c.tramos))
    const r = armarRecorrido(manzanas, red, { ...sinHacer, primero })!
    const metros = [...urgentes].reduce((s, i) => s + largoDe(red.tramos[i].puntos), 0)
    let hechos = 0
    let otros = 0
    for (const p of r.pasos) {
      if (hechos >= metros - 1) break
      const suyo = [...urgentes].some((i) => red.tramos[i].puntos.every((q) => p.linea.some((x) => mismoPunto(x, q))))
      if (suyo) hechos += p.metros
      else if (!p.dePaso) otros += p.metros
    }
    expect(hechos).toBeGreaterThanOrEqual(metros - 1)
    expect(otros).toBe(0)
  })

  it('no pasa por lo hecho, y si está todo hecho no hay recorrido', () => {
    const manzanas = manzanasDel(20)
    const claves = clavesDe(manzanas)
    const entero = armarRecorrido(manzanas, red, sinHacer)!
    const mitad = armarRecorrido(manzanas, red, { ...sinHacer, hechas: new Set(claves.slice(0, 8)) })!
    expect(mitad.metros).toBeLessThan(entero.metros)
    expect(armarRecorrido(manzanas, red, { ...sinHacer, hechas: new Set(claves) })).toBeNull()
  })

  it('el tiempo es a paso tranquilo', () => {
    expect(minutosDe(2100)).toBe(30)
    expect(minutosDe(10)).toBe(1)
  })
})
