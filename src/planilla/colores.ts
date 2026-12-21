/** Los colores de la planilla que usa la congregación. */
export const VERDE_TITULO = '#b6d7a8'
export const VERDE_ENCABEZADO = '#274e13'
const VERDE_MEDIO = '#b6d7a8'
const VERDE_CLARO = '#d9ead3'
const VERDE_SABADO = '#93c47d'

export const COLUMNAS = ['Día', 'Horario', 'Lugar de encuentro', 'Conductor', 'Grupo', 'Territorio']

/** Fondo de las filas de un día (1 = lunes) y de la celda con su nombre. */
export function coloresDia(dia: number): { fila: string; celda: string } {
  if (dia === 6) return { fila: VERDE_CLARO, celda: VERDE_SABADO }
  const fila = dia === 1 || dia === 3 || dia === 5 ? VERDE_MEDIO : VERDE_CLARO
  return { fila, celda: fila }
}
