import { describe, expect, it } from 'vitest'
import { aristaCercana, borrarArista, moverArista } from './aristas'

const cuadrado = [
  { lat: 0, lng: 0 },
  { lat: 0, lng: 10 },
  { lat: 10, lng: 10 },
  { lat: 10, lng: 0 },
]
const enPixeles = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 100 },
  { x: 0, y: 100 },
]

describe('aristas', () => {
  it('encuentra el lado tocado, incluido el que cierra el polígono', () => {
    expect(aristaCercana(enPixeles, { x: 50, y: 4 }, 10)).toBe(0)
    expect(aristaCercana(enPixeles, { x: 97, y: 60 }, 10)).toBe(1)
    expect(aristaCercana(enPixeles, { x: 3, y: 50 }, 10)).toBe(3)
  })

  it('no encuentra nada si el toque cae lejos de los lados', () => {
    expect(aristaCercana(enPixeles, { x: 50, y: 50 }, 10)).toBeNull()
  })

  it('mover un lado corre sus dos vértices y deja el resto', () => {
    expect(moverArista(cuadrado, 1, 0, 5)).toEqual([
      { lat: 0, lng: 0 },
      { lat: 0, lng: 15 },
      { lat: 10, lng: 15 },
      { lat: 10, lng: 0 },
    ])
    expect(moverArista(cuadrado, 3, 2, 0)[0]).toEqual({ lat: 2, lng: 0 })
  })

  it('borrar un lado junta sus vértices en el medio', () => {
    expect(borrarArista(cuadrado, 0)).toEqual([
      { lat: 0, lng: 5 },
      { lat: 10, lng: 10 },
      { lat: 10, lng: 0 },
    ])
  })

  it('no deja un polígono con menos de tres vértices', () => {
    expect(borrarArista(cuadrado.slice(0, 3), 0)).toBeNull()
  })
})
