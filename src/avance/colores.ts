/** Colores del mapa de manzanas. Los que son var(--…) están en index.css y cambian con el modo oscuro. */
export const COLOR_HECHA = 'var(--hecha)'
export const COLOR_FALTA = 'var(--manzana)'
/** Lo que quedó sin hacer la vez anterior. */
export const COLOR_ANTERIOR = 'var(--naranja)'
export const COLOR_NO_VISITAR = 'var(--rojo)'

/** El color del recorrido según cuánto se lleva caminado: 0 al arrancar, 1 al terminar. */
export function colorRecorrido(avance: number): string {
  const [de, a, parte] = avance < 0.5 ? ['inicio', 'medio', avance * 2] : ['medio', 'fin', avance * 2 - 1]
  return `color-mix(in oklab, var(--recorrido-${a}) ${(parte * 100).toFixed(1)}%, var(--recorrido-${de}))`
}
/** Los mismos colores, todos juntos, para la referencia. */
export const DEGRADE_RECORRIDO = 'linear-gradient(in oklab to right, var(--recorrido-inicio), var(--recorrido-medio), var(--recorrido-fin))'
