import { afterEach, describe, expect, it } from 'vitest'
import type { Salida } from '../salidas/salidas'
import { armarPdf, celdasExcel } from './exportar'
import {
  diaDe,
  faltaEnFila,
  filaDeFija,
  filasNuevas,
  filasPlanilla,
  guardarBorrador,
  leerNumeros,
  lunesDe,
  porDia,
  tituloPlanilla,
  type SalidaFija,
} from './planilla'

const base: Salida = {
  id: 1,
  fecha: '2026-12-14',
  hora: '09:00:00',
  conductor_id: 'u',
  conductor: 'Carlos',
  lugar: { id: 1, nombre: 'Cabral', direccion: 'Nereidas 1260', lat: 0, lng: 0 },
  grupos: [
    { id: 10, nombre: 'Grupo 10' },
    { id: 2, nombre: 'Grupo 2' },
  ],
  territorios: [
    { id: 1, numero: 91 },
    { id: 2, numero: 92 },
  ],
}
const zoom: Salida = { ...base, id: 2, fecha: '2026-12-16', hora: '19:30:00', lugar: null, grupos: [], territorios: [], toda_congregacion: true, por_telefono: true }

afterEach(() => localStorage.clear())

describe('fechas de la semana', () => {
  it('encuentra el lunes, también desde un domingo', () => {
    expect(lunesDe('2026-12-20')).toBe('2026-12-14')
    expect(lunesDe('2026-12-14')).toBe('2026-12-14')
    expect(diaDe('2026-12-20')).toBe(7)
  })
  it('arma el título como en la planilla, también entre dos meses', () => {
    expect(tituloPlanilla('2026-12-14')).toBe('PROGRAMA DE PREDICACIÓN DEL 14 AL 20 DE DICIEMBRE')
    expect(tituloPlanilla('2026-12-28')).toBe('PROGRAMA DE PREDICACIÓN DEL 28 DE DICIEMBRE AL 3 DE ENERO')
  })
})

describe('filas de la planilla', () => {
  it('escribe cada dato como en la planilla de hoy', () => {
    expect(filasPlanilla([base, zoom])).toEqual([
      { dia: 1, hora: '9:00', lugar: 'Cabral (Nereidas 1260)', conductor: 'Carlos', grupo: '2-10', territorio: '91-92' },
      { dia: 3, hora: '19:30', lugar: 'Zoom', conductor: 'Carlos', grupo: 'Cong', territorio: 'Teléfono' },
    ])
  })
  it('al filtrar por grupo quedan las suyas y las de toda la congregación', () => {
    expect(filasPlanilla([base, zoom], 2)).toHaveLength(2)
    expect(filasPlanilla([base, zoom], 5).map((f) => f.grupo)).toEqual(['Cong'])
  })
  it('junta las filas de un mismo día', () => {
    expect(porDia(filasPlanilla([base, { ...base, id: 3 }, zoom])).map((d) => [d.dia, d.filas.length])).toEqual([
      [1, 2],
      [3, 1],
    ])
  })
})

describe('armar la semana', () => {
  const fija: SalidaFija = { id: 4, dia: 3, hora: '18:00:00', toda_congregacion: false, por_telefono: false, grupos: [{ id: 2, nombre: 'Grupo 2' }] }

  it('dice qué falta, y por teléfono no pide lugar ni territorio', () => {
    const fila = filaDeFija(fija, '2026-12-14')
    expect(fila.fecha).toBe('2026-12-16')
    expect(faltaEnFila(fila)).toEqual(['conductor', 'territorios', 'lugar de encuentro'])
    expect(faltaEnFila({ ...fila, conductorId: 'u', telefono: true })).toEqual([])
  })
  it('lee los territorios escritos de cualquier forma', () => {
    expect(leerNumeros('4-5, 5 y 12')).toEqual([4, 5, 12])
  })
  it('recupera el borrador, y si cambió el horario fijo usa el nuevo', () => {
    const fila = { ...filaDeFija(fija, '2026-12-14'), hora: '17:00', conductorId: 'u' }
    guardarBorrador([fila], [fija], '2026-12-14', 'yo')
    expect(filasNuevas([fija], '2026-12-14', 'yo')[0]).toMatchObject({ hora: '17:00', conductorId: 'u' })
    expect(filasNuevas([{ ...fija, hora: '19:00:00' }], '2026-12-14', 'yo')[0]).toMatchObject({ hora: '19:00', conductorId: 'u' })
    expect(filasNuevas([fija], '2026-12-14', 'otro')[0].conductorId).toBe('')
  })
})

describe('archivos', () => {
  it('el Excel combina el título y los días', () => {
    const datos = celdasExcel('TÍTULO', filasPlanilla([base, { ...base, id: 3 }]))
    expect(datos).toHaveLength(4)
    expect(datos[0]?.[0]).toMatchObject({ value: 'TÍTULO', columnSpan: 6 })
    expect(datos[2]?.[0]).toMatchObject({ value: 'Lunes', rowSpan: 2 })
    expect(datos[3]?.[0]).toBeNull()
  })
  it('el PDF tiene una sola hoja y sus índices apuntan a cada objeto', async () => {
    const pdf = await new Promise<string>((listo) => {
      const lector = new FileReader()
      lector.onload = () => listo(lector.result as string)
      lector.readAsText(armarPdf(new Uint8Array([1, 2, 3]), 1850, 1400), 'latin1')
    })
    expect(pdf).toContain('/Count 1')
    const inicios = [...pdf.matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]))
    expect(inicios).toHaveLength(5)
    inicios.forEach((i, n) => expect(pdf.slice(i)).toMatch(new RegExp(`^${n + 1} 0 obj`)))
  })
})
