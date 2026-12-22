import { describe, expect, it } from 'vitest'
import crudo from '../../public/datos/base-pinamar.json?raw'
import { leerFondo, ubicarCarteles, type ArchivoFondo } from './fondo'

const archivo = JSON.parse(crudo) as ArchivoFondo
const fondo = leerFondo(archivo)
const medir = (texto: string) => texto.length * 6

describe('fondo del mapa', () => {
  it('trae las calles de Pinamar en su lugar', () => {
    const bunge = fondo.calles.filter((c) => c.nombre.includes('Bunge'))
    expect(bunge.length).toBeGreaterThan(0)
    for (const { caja } of bunge) {
      const lng = (caja[0] - 0.5) * 360
      const lat = (Math.atan(Math.sinh((0.5 - caja[1]) * 2 * Math.PI)) * 180) / Math.PI
      expect(lng).toBeGreaterThan(-56.95)
      expect(lng).toBeLessThan(-56.8)
      expect(lat).toBeGreaterThan(-37.2)
      expect(lat).toBeLessThan(-37.05)
    }
  })

  it('de lejos no pone nombres y al acercar aparecen más calles', () => {
    expect(ubicarCarteles(fondo.calles, 13, medir)).toEqual([])
    const cuantas = (z: number) => new Set(ubicarCarteles(fondo.calles, z, medir).map((c) => c.texto)).size
    expect(cuantas(15)).toBeGreaterThan(0)
    expect(cuantas(17)).toBeGreaterThan(cuantas(15))
  })

  it('los nombres esquivan los números de los territorios', () => {
    const escala = 256 * 2 ** 17
    const antes = ubicarCarteles(fondo.calles, 17, medir)
    const numeros = antes.slice(0, 40).map((c) => [c.x / escala, c.y / escala] as const)
    for (const c of ubicarCarteles(fondo.calles, 17, medir, numeros))
      for (const [x, y] of numeros) expect(Math.hypot(c.x - x * escala, c.y - y * escala)).toBeGreaterThan(14)
  })

  it('ningún nombre queda cabeza abajo ni se repite pegado', () => {
    const carteles = ubicarCarteles(fondo.calles, 17, medir)
    for (const c of carteles) expect(Math.abs(c.angulo)).toBeLessThanOrEqual(Math.PI / 2)
    for (const [i, a] of carteles.entries())
      for (const b of carteles.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(6)
  })
})
