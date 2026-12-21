import { describe, expect, it } from 'vitest'
import type { Manzana } from '../calles/manzanas'
import { aplicarMarcas, faltaron } from './avance'

const claves = ['m/a', 'm/b', 'm/c', 'm/d']

describe('faltaron', () => {
  it('sin salidas anteriores, o si se terminó, no falta nada', () => {
    expect(faltaron(claves, [])).toBeNull()
    expect(faltaron(claves, [{ fecha: '2026-12-01', hechas: claves }])).toBeNull()
  })

  it('dice qué quedó sin hacer la vez anterior', () => {
    expect(faltaron(claves, [{ fecha: '2026-12-01', hechas: ['m/a', 'm/c'] }])).toEqual({ fecha: '2026-12-01', cuadras: ['m/b', 'm/d'] })
  })

  it('suma lo hecho en varias salidas hasta completar el territorio, y ahí empieza otra vuelta', () => {
    const primera = { fecha: '2026-11-01', hechas: ['m/a', 'm/b'] }
    const segunda = { fecha: '2026-11-15', hechas: ['m/c', 'm/d'] }
    expect(faltaron(claves, [primera, segunda])).toBeNull()
    expect(faltaron(claves, [primera, segunda, { fecha: '2026-12-01', hechas: ['m/a'] }])?.cuadras).toEqual(['m/b', 'm/c', 'm/d'])
  })

  it('una vez trabajado sin marcar nada cuenta como completo', () => {
    expect(faltaron(claves, [{ fecha: '2026-11-01', hechas: ['m/a'] }, { fecha: '2026-11-15', hechas: [] }])).toBeNull()
  })
})

it('las marcas sin mandar se aplican en orden', () => {
  const manzana = { clave: 'm', centro: [0, 0], contorno: [], cuadras: [] } as Manzana
  const marca = (cuadras: string[], hechas: boolean) => ({ territorioId: 1, manzana, cuadras, hechas })
  expect(aplicarMarcas({ 1: ['m/a'] }, [marca(['b', 'c'], true), marca(['a', 'b'], false)])).toEqual({ 1: ['m/c'] })
})
