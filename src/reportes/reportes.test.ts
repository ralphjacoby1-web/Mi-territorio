import { describe, expect, it } from 'vitest'
import type { Territorio } from '../mapa/territorios'
import type { Salida } from '../salidas/salidas'
import { contar, delAnio, filtrar, losQueEsperan, mesesDe, nivelDe, personalesDelAnio, planillasPorMes, registrosDe, textoEspera, TODA } from './reportes'
import { informeDelAnio } from './exportar'

const HOY = '2026-12-22'
const limite = { type: 'Polygon' as const, coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }
const territorios = [4, 5, 6].map((n) => ({ id: n * 10, numero: n, nombre: null, tipo: n === 4 ? 'Casas' : null, limite })) as Territorio[]
const salida = (id: number, fecha: string, numeros: number[], mas: Partial<Salida> = {}): Salida => ({
  id,
  fecha,
  hora: '09:30:00',
  conductor_id: 'u',
  conductor: 'Juan',
  lugar: null,
  grupos: [{ id: 1, nombre: 'Grupo 1' }],
  territorios: numeros.map((n) => ({ id: n * 10, numero: n })),
  cerrada: true,
  ...mas,
})
const sinFiltros = { mes: null, territorio: null, conductor: '', grupo: '', tipo: '', sinCerrar: false }

describe('historial', () => {
  it('cuenta lo cerrado y lo que ya pasó, no lo futuro, lo no trabajado ni lo de teléfono', () => {
    const r = registrosDe(
      [
        salida(1, '2026-12-01', [4, 5], { territorios: [{ id: 40, numero: 4, trabajado: true }, { id: 50, numero: 5, trabajado: false }] }),
        salida(2, '2026-12-10', [6], { cerrada: false }),
        salida(3, HOY, [5], { cerrada: false }),
        salida(4, '2026-12-11', [5], { por_telefono: true }),
      ],
      territorios,
      HOY,
    )
    expect(r.map((x) => [x.numero, x.cerrada, x.tipo])).toEqual([
      [6, false, 'Sin tipo'],
      [4, true, 'Casas'],
    ])
  })

  it('cada gráfico respeta los demás filtros pero no el suyo', () => {
    const r = registrosDe(
      [salida(1, '2026-03-02', [4]), salida(2, '2026-03-03', [5], { conductor: 'Maxi' }), salida(3, '2026-04-02', [4], { toda_congregacion: true, grupos: [] })],
      territorios,
      HOY,
    )
    const f = { ...sinFiltros, mes: 3, conductor: 'Juan' }
    expect(filtrar(r, f)).toHaveLength(1)
    expect(contar(filtrar(r, f, 'conductor').map((x) => x.conductor))).toEqual([
      { nombre: 'Juan', cantidad: 1 },
      { nombre: 'Maxi', cantidad: 1 },
    ])
    expect(filtrar(r, f, 'mes')).toHaveLength(2)
    expect(filtrar(r, { ...sinFiltros, grupo: TODA })).toHaveLength(1)
  })

  it('un territorio personal aparece en cada año en que alguien lo tuvo', () => {
    const p = { territorio_id: 40, numero: 4, publicador_id: 1, publicador: 'Marta', fecha_entrega: '2025-11-01', fecha_devolucion: '2026-02-01' }
    expect([2024, 2025, 2026, 2027].map((a) => personalesDelAnio([p], a).length)).toEqual([0, 1, 1, 0])
    expect(personalesDelAnio([{ ...p, fecha_devolucion: null }], 2027)).toHaveLength(1)
  })
})

describe('el año', () => {
  it('enciende según cuánto esperaba al terminar cada mes, mirando también el año anterior', () => {
    const r = registrosDe([salida(1, '2025-12-20', [4]), salida(2, '2026-06-10', [4, 5])], territorios, HOY)
    const meses = mesesDe(r, territorios, 2026, HOY, 2025)
    expect(meses[0].niveles).toEqual(new Map([[4, 0]]))
    expect(meses[4].niveles.get(4)).toBe(3)
    expect(meses[5]).toMatchObject({ hechos: 2, futuro: false })
    expect(meses[11].niveles.get(5)).toBe(4)
    expect(mesesDe(r, territorios, 2027, HOY, 2025)[0].futuro).toBe(true)
    expect(delAnio(r, 2026)).toHaveLength(2)
  })

  it('ordena los que más esperan y saca los que tiene alguien', () => {
    const r = registrosDe([salida(1, '2026-06-01', [4]), salida(2, '2026-12-01', [5]), salida(3, '2026-01-01', [6])], territorios, HOY)
    const personales = [{ territorio_id: 60, numero: 6, publicador_id: 1, publicador: 'Marta', fecha_entrega: '2026-02-01', fecha_devolucion: null }]
    expect(losQueEsperan(r, { territorios, personales }, 2026, HOY).esperan.map((e) => e.numero)).toEqual([4, 5])
    expect(losQueEsperan(r, { territorios, personales: [] }, 2026, HOY).esperan[0]).toEqual({ numero: 6, dias: 355 })
    expect(losQueEsperan([], { territorios, personales: [] }, 2026, HOY).sinRegistro).toBe(3)
  })

  it('textos y niveles', () => {
    expect([0, 44, 45, 91, 122, 183].map(nivelDe)).toEqual([0, 0, 1, 2, 3, 4])
    expect([0, 1, 30, 100].map(textoEspera)).toEqual(['hoy', '1 día', '30 días', '3 meses'])
  })

  it('el informe tiene una fila por territorio, también los que no se hicieron', () => {
    const { columnas, filas } = informeDelAnio(registrosDe([salida(1, '2026-03-02', [4]), salida(2, '2026-03-20', [4])], territorios, HOY), territorios, 2026)
    expect(filas).toHaveLength(3)
    expect(filas[0]).toHaveLength(columnas.length)
    expect([filas[0][4], filas[0][14], filas[0][15]]).toEqual([2, 2, '20/3/2026'])
  })
})

it('ordena las planillas por mes, de la más nueva a la más vieja', () => {
  const semanas = ['2026-11-30', '2026-12-14', '2026-12-07', '2025-12-29'].map((lunes, id) => ({ id, lunes }))
  expect(planillasPorMes(semanas, 2026).map((m) => [m.mes, m.semanas.map((s) => s.lunes)])).toEqual([
    [12, ['2026-12-14', '2026-12-07']],
    [11, ['2026-11-30']],
  ])
})
