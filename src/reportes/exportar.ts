import type { Territorio } from '../mapa/territorios'
import { horaCorta, type TerritorioPersonal } from '../salidas/salidas'
import { fechaNumeros, MESES, mesDe, SIN_TIPO, type Registro } from './reportes'

type Tabla = { hoja: string; columnas: { titulo: string; ancho: number }[]; filas: (string | number)[][] }

/** El informe del año: una fila por territorio, con cuántas veces se trabajó cada mes. */
export function informeDelAnio(registros: Registro[], territorios: Territorio[], anio: number): Tabla {
  const porNumero = new Map<number, Registro[]>()
  for (const r of registros) porNumero.set(r.numero, [...(porNumero.get(r.numero) ?? []), r])
  return {
    hoja: `Informe ${anio}`,
    columnas: [
      { titulo: 'Territorio', ancho: 12 },
      { titulo: 'Tipo', ancho: 16 },
      ...MESES.map((m) => ({ titulo: m, ancho: 12 })),
      { titulo: 'Total', ancho: 9 },
      { titulo: 'Última vez en el año', ancho: 22 },
    ],
    filas: [...territorios]
      .sort((a, b) => a.numero - b.numero)
      .map((t) => {
        const veces = porNumero.get(t.numero) ?? []
        const ultima = veces.reduce((u, r) => (r.fecha > u ? r.fecha : u), '')
        return [t.numero, t.tipo ?? SIN_TIPO, ...MESES.map((_, i) => veces.filter((r) => mesDe(r.fecha) === i + 1).length), veces.length, ultima ? fechaNumeros(ultima) : '']
      }),
  }
}

export function tablaHistorial(registros: Registro[]): Tabla {
  return {
    hoja: 'Historial',
    columnas: [
      { titulo: 'Fecha', ancho: 13 },
      { titulo: 'Hora', ancho: 9 },
      { titulo: 'Territorio', ancho: 12 },
      { titulo: 'Tipo', ancho: 16 },
      { titulo: 'Conductor', ancho: 28 },
      { titulo: 'Grupo', ancho: 26 },
      { titulo: 'Lugar de encuentro', ancho: 32 },
      { titulo: 'Estado', ancho: 13 },
    ],
    filas: registros.map((r) => [fechaNumeros(r.fecha), horaCorta(r.hora), r.numero, r.tipo, r.conductor, r.grupos.join(', '), r.lugar, r.cerrada ? 'Cerrada' : 'Sin cerrar']),
  }
}

export function tablaPersonales(personales: TerritorioPersonal[]): Tabla {
  return {
    hoja: 'Personales',
    columnas: [
      { titulo: 'Territorio', ancho: 12 },
      { titulo: 'Lo tiene o lo tuvo', ancho: 30 },
      { titulo: 'Entregado', ancho: 13 },
      { titulo: 'Devuelto', ancho: 13 },
    ],
    filas: personales.map((p) => [p.numero, p.publicador, fechaNumeros(p.fecha_entrega), p.fecha_devolucion ? fechaNumeros(p.fecha_devolucion) : '']),
  }
}

export async function aExcelTabla({ hoja, columnas, filas }: Tabla): Promise<Blob> {
  // Sin hilos aparte: con muchas filas, la versión "browser" abre un worker desde un blob y la CSP no lo permite.
  const { default: escribir } = await import('write-excel-file/universal-single-thread')
  return escribir(
    [
      columnas.map((c) => ({ value: c.titulo, type: String, fontWeight: 'bold' as const, backgroundColor: '#ececec' })),
      ...filas.map((f) => f.map((v) => (typeof v === 'number' ? { value: v, type: Number } : { value: v, type: String }))),
    ],
    { sheet: hoja, orientation: 'landscape', stickyRowsCount: 1, columns: columnas.map((c) => ({ width: c.ancho })) },
  ).toBlob()
}
