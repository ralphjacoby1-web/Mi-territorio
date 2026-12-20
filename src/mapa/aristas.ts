/** Operaciones sobre las aristas (lados) de un polígono, sin depender del mapa. */

type Punto = { x: number; y: number }
type LatLng = { lat: number; lng: number }

/**
 * Devuelve el índice i de la arista (vértice i → vértice i+1, cerrando con el primero)
 * más cercana al punto, si está a menos de `tolerancia`. Los puntos van en píxeles.
 */
export function aristaCercana(vertices: Punto[], p: Punto, tolerancia: number): number | null {
  let mejor: number | null = null
  let distancia = tolerancia
  for (let i = 0; i < vertices.length; i++) {
    const d = distanciaASegmento(p, vertices[i], vertices[(i + 1) % vertices.length])
    if (d <= distancia) {
      distancia = d
      mejor = i
    }
  }
  return mejor
}

/** Mueve los dos vértices de la arista i, así el lado se corre entero sin torcerse. */
export function moverArista<T extends LatLng>(vertices: T[], i: number, dLat: number, dLng: number): LatLng[] {
  const j = (i + 1) % vertices.length
  return vertices.map((v, k) => (k === i || k === j ? { lat: v.lat + dLat, lng: v.lng + dLng } : { lat: v.lat, lng: v.lng }))
}

/**
 * Borra la arista i juntando sus dos vértices en uno, en el medio. El polígono pierde
 * un lado. Devuelve null si quedaría con menos de tres vértices.
 */
export function borrarArista<T extends LatLng>(vertices: T[], i: number): LatLng[] | null {
  if (vertices.length <= 3) return null
  const j = (i + 1) % vertices.length
  const medio = { lat: (vertices[i].lat + vertices[j].lat) / 2, lng: (vertices[i].lng + vertices[j].lng) / 2 }
  const resultado: LatLng[] = []
  vertices.forEach((v, k) => {
    if (k === i) resultado.push(medio)
    else if (k !== j) resultado.push({ lat: v.lat, lng: v.lng })
  })
  return resultado
}

function distanciaASegmento(p: Punto, a: Punto, b: Punto): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const largo = dx * dx + dy * dy
  const t = largo === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / largo))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}
