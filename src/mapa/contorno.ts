import type { Polygon } from 'geojson'

/** El contorno de un territorio como dibujo suelto, centrado en un cuadrado de lado x lado. */
export const contorno = (limite: Polygon, lado = 100): string => contornos([limite], lado, lado)[0]

/** Los contornos de varios territorios en un mismo dibujo, cada uno en su lugar. */
export function contornos(limites: Polygon[], anchoTotal: number, altoTotal: number): string[] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of limites.flatMap((l) => l.coordinates[0])) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  // Un grado de longitud mide menos que uno de latitud.
  const achatar = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
  const [ancho, alto] = [(x1 - x0) * achatar, y1 - y0]
  const escala = Math.min(anchoTotal / Math.max(ancho, 1e-9), altoTotal / Math.max(alto, 1e-9))
  const [dx, dy] = [(anchoTotal - ancho * escala) / 2, (altoTotal - alto * escala) / 2]
  return limites.map(
    (l) => `M${l.coordinates[0].map(([x, y]) => `${((x - x0) * achatar * escala + dx).toFixed(1)} ${((y1 - y) * escala + dy).toFixed(1)}`).join('L')}Z`,
  )
}
