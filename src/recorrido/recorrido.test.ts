import type { FeatureCollection, Polygon } from 'geojson'
import { describe, expect, it } from 'vitest'
import datosManzanas from '../../public/datos/manzanas-norte-pinamar.json?raw'
import datosTerritorios from '../../supabase/datos/territorios-norte-pinamar.geojson?raw'
import { claveCuadra, clavesDe } from '../avance/avance'
import { largoDe, leerRed, manzanasDeTerritorio, metrosEntre, mismoPunto, type ArchivoManzanas } from '../calles/manzanas'
import { armarRecorrido, emparejar, minutosDe, type Recorrido } from './recorrido'

const red = leerRed(JSON.parse(datosManzanas) as ArchivoManzanas)
const territorios = (JSON.parse(datosTerritorios) as FeatureCollection<Polygon>).features
const manzanasDel = (numero: number) => manzanasDeTerritorio(territorios.find((t) => t.properties?.numero === numero)!.geometry, red)
/** Cada trecho sigue donde terminó el anterior, el último termina donde empieza el primero y por ninguna calle se pasa más de dos veces. */
function esUnaVuelta({ trechos }: Recorrido) {
  trechos.forEach((t, i) => expect(mismoPunto(trechos.at(i - 1)!.linea.at(-1)!, t.linea[0])).toBe(true))
  const veces = new Map<string, number>()
  for (const { linea } of trechos) {
    const clave = [linea.join(), [...linea].reverse().join()].sort()[0]
    veces.set(clave, (veces.get(clave) ?? 0) + 1)
  }
  expect(Math.max(...veces.values())).toBeLessThanOrEqual(2)
}
const sinHacer = { hechas: new Set<string>(), desde: null }

describe('armarRecorrido', () => {
  it('en los 134 territorios da una vuelta por todas las cuadras y termina donde empezó, sin repetir de más', () => {
    let total = 0
    let necesario = 0
    for (const t of territorios) {
      const manzanas = manzanasDeTerritorio(t.geometry, red)
      const r = armarRecorrido(manzanas, red, sinHacer)
      expect(r, `territorio ${t.properties?.numero}`).not.toBeNull()
      esUnaVuelta(r!)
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
    expect(total / necesario).toBeLessThan(1.23)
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

  it('va al encuentro y vuelve: termina donde empieza también con el territorio a medias', () => {
    const manzanas = manzanasDel(21)
    const [lng, lat] = manzanas[0].contorno[0]
    const claves = clavesDe(manzanas)
    for (const desde of [null, { lat: lat + 0.004, lng }])
      for (const saltear of [2, 3, 5]) {
        const hechas = new Set(claves.filter((_, i) => i % saltear !== 0))
        const r = armarRecorrido(manzanas, red, { hechas, desde })!
        esUnaVuelta(r)
        const pisados = new Set(r.trechos.flatMap((t) => t.linea.map((p) => p.join())))
        for (const m of manzanas) for (const c of m.cuadras) if (!hechas.has(claveCuadra(m, c))) for (const i of c.tramos) for (const p of red.tramos[i].puntos) expect(pisados.has(p.join())).toBe(true)
      }
  })

  it('no pasa por lo hecho, y si está todo hecho no hay recorrido', () => {
    const manzanas = manzanasDel(20)
    const claves = clavesDe(manzanas)
    const entero = armarRecorrido(manzanas, red, sinHacer)!
    const mitad = armarRecorrido(manzanas, red, { ...sinHacer, hechas: new Set(claves.slice(0, 8)) })!
    expect(mitad.metros).toBeLessThan(entero.metros)
    expect(armarRecorrido(manzanas, red, { ...sinHacer, hechas: new Set(claves) })).toBeNull()
  })

  it('une las esquinas de a dos con la menor distancia, sean pocas o muchas', () => {
    // De a dos en una recta: lo mejor es cada una con su vecina, aunque la más cercana sea la del medio.
    const metros = (a: number, b: number) => Math.abs(a - b)
    const suma = (ns: number[]) => emparejar(ns, metros).reduce((s, [a, b]) => s + metros(a, b), 0)
    expect(suma([0, 10, 19, 29])).toBe(20)
    const muchas = Array.from({ length: 15 }, (_, i) => [i * 19, i * 19 + 10]).flat()
    expect(suma(muchas)).toBe(150)
  })

  it('el tiempo es a paso tranquilo', () => {
    expect(minutosDe(2100)).toBe(30)
    expect(minutosDe(10)).toBe(1)
  })
})
