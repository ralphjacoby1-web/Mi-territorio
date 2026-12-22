import { describe, expect, it } from 'vitest'
import { dibujar, type Pixel } from './dibujo'
import type { Trecho } from './recorrido'

const aPixel = ([x, y]: Trecho['linea'][number]) => ({ x, y })
const trecho = (linea: Trecho['linea'], lado: Trecho['lado'] = 0, dePaso = false): Trecho => ({ linea, lado, dePaso })
/** Para dónde apunta: de la muesca a la punta. */
const rumbo = ({ contorno: [punta, , muesca] }: { contorno: Pixel[] }) => [Math.sign(Math.round(punta.x - muesca.x)), Math.sign(Math.round(punta.y - muesca.y))]

describe('dibujar', () => {
  it('cada cuadra lleva una flecha hacia donde se camina, y la línea se cierra', () => {
    const { lineas, flechas } = dibujar([trecho([[0, 0], [100, 0]]), trecho([[100, 0], [100, 100]]), trecho([[100, 100], [0, 100]]), trecho([[0, 100], [0, 0]])], aPixel)
    expect(flechas.map(rumbo)).toEqual([[1, 0], [0, 1], [-1, 0], [0, -1]])
    lineas.forEach(({ puntos: [b] }, i) => {
      const a = lineas.at(i - 1)!.puntos.at(-1)!
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.1)
    })
    // El color avanza parejo desde el arranque hasta el final.
    expect(flechas.map((f) => f.avance)).toEqual([0.125, 0.375, 0.625, 0.875])
  })

  it('la ida y la vuelta por la misma calle van separadas, y la que es de paso aparte', () => {
    const { lineas, flechas } = dibujar([trecho([[0, 0], [100, 0]], -1), trecho([[100, 0], [0, 0]], -1, true)], aPixel)
    expect(flechas.map(rumbo)).toEqual([[1, 0], [-1, 0]])
    expect(flechas[0].contorno[0].y - flechas[1].contorno[0].y).toBeCloseTo(10)
    expect(lineas.map((l) => l.dePaso)).toEqual([false, true])
  })
})
