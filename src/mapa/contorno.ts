import type { Polygon } from 'geojson'

/** El contorno de un territorio como dibujo suelto, centrado en un cuadrado de lado x lado. */
export function contorno(limite: Polygon, lado = 100): string {
  const puntos = limite.coordinates[0]
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of puntos) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  // Un grado de longitud mide menos que uno de latitud.
  const achatar = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
  const [ancho, alto] = [(x1 - x0) * achatar, y1 - y0]
  const escala = lado / Math.max(ancho, alto, 1e-9)
  const [dx, dy] = [(lado - ancho * escala) / 2, (lado - alto * escala) / 2]
  return `M${puntos.map(([x, y]) => `${((x - x0) * achatar * escala + dx).toFixed(1)} ${((y1 - y) * escala + dy).toFixed(1)}`).join('L')}Z`
}
