import { describe, expect, it } from 'vitest'
import { levantar, pasarPor, SIN_TRAZO } from './trazo'

/** Pasa el dedo por esas manzanas y lo levanta. */
function pintar(por: string, hechas: string) {
  const estaHecha = (c: string) => hechas.includes(c)
  return levantar([...por].reduce((t, c) => pasarPor(t, c, estaHecha), SIN_TRAZO), estaHecha)
}

describe('pintar con el dedo', () => {
  it('pinta por donde pasa, y las que ya estaban quedan igual', () => {
    expect(pintar('abc', '')).toEqual({ claves: ['a', 'b', 'c'], hechas: true })
    expect(pintar('abc', 'b')).toEqual({ claves: ['a', 'c'], hechas: true })
  })

  it('volver a pasar por la misma no la borra', () => {
    expect(pintar('abab', '')).toEqual({ claves: ['a', 'b'], hechas: true })
  })

  it('seguir pintando desde una hecha no la borra', () => {
    expect(pintar('abc', 'a')).toEqual({ claves: ['b', 'c'], hechas: true })
  })

  it('pasar por varias hechas las borra, y ya no pinta', () => {
    expect(pintar('abc', 'ab')).toEqual({ claves: ['a', 'b'], hechas: false })
  })

  it('un trazo que no sale de una hecha la borra', () => {
    expect(pintar('a', 'a')).toEqual({ claves: ['a'], hechas: false })
  })
})
