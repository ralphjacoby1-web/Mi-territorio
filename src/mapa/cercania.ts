/** Hasta esta distancia dos territorios se consideran pegados (una calle de por medio). */
export const METROS_AL_LADO = 40

export function textoCercania(metros: number | null): string {
  if (metros == null) return ''
  if (metros <= METROS_AL_LADO) return 'al lado'
  if (metros < 950) return `a ${Math.ceil(metros / 50) * 50} m`
  return `a ${(metros / 1000).toFixed(1).replace('.', ',')} km`
}

/** [lng, lat] */
export type Punto = [number, number]

/** Metros entre los bordes de dos figuras: del vértice de una al lado más cercano de la otra. */
export function metrosEntreFiguras(a: Punto[], b: Punto[]): number {
  const escala = Math.cos((a[0][1] * Math.PI) / 180)
  const enMetros = (ps: Punto[]): Punto[] => ps.map(([x, y]) => [x * escala * 111_320, y * 111_320])
  const [ma, mb] = [enMetros(a), enMetros(b)]
  return Math.min(deVerticesALados(ma, mb), deVerticesALados(mb, ma))
}

function deVerticesALados(vertices: Punto[], figura: Punto[]): number {
  let minimo = Infinity
  for (const [px, py] of vertices) {
    for (let i = 0; i < figura.length; i++) {
      const [ax, ay] = figura[i]
      const [bx, by] = figura[Math.min(i + 1, figura.length - 1)]
      const largo = (bx - ax) ** 2 + (by - ay) ** 2
      const t = largo ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / largo)) : 0
      minimo = Math.min(minimo, Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)))
    }
  }
  return minimo
}
