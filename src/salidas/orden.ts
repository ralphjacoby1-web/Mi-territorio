import { contiene, metrosEntre } from '../calles/manzanas'
import { METROS_AL_LADO, metrosEntreFiguras, type Punto } from '../mapa/cercania'
import type { Territorio } from '../mapa/territorios'

/** Un territorio de la salida en el orden que conviene. metros: desde el punto de encuentro o desde el anterior. */
export type Paso = { territorio: Territorio; metros: number | null }

const figura = (t: Territorio) => t.limite.coordinates[0] as Punto[]
/** Los que están pegados empatan, sea la calle de por medio ancha o angosta. */
const tramo = ({ metros }: Paso) => (metros == null || metros <= METROS_AL_LADO ? 0 : metros)

function centro(t: Territorio): Punto {
  const [xs, ys] = [0, 1].map((eje) => figura(t).map((p) => p[eje]))
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}
const entreCentros = (a: Territorio, b: Territorio) => metrosEntre(centro(a), centro(b))

/**
 * En qué orden conviene hacer los territorios de una salida: primero el que quedó a medias (o, si no hay,
 * el más cercano al punto de encuentro) y después siempre el que quede más cerca del anterior.
 * Entre varios pegados, el que tiene el centro más cerca.
 */
export function ordenar(territorios: Territorio[], lugar: { lat: number; lng: number } | null, aMedias: ReadonlySet<number> = new Set()): Paso[] {
  const punto: Punto | null = lugar && [lugar.lng, lugar.lat]
  const desdeElLugar = (t: Territorio) => (punto ? (contiene(figura(t), punto) ? 0 : metrosEntreFiguras([punto], figura(t))) : null)
  const faltan = [...territorios].sort((a, b) => a.numero - b.numero)
  const pasos: Paso[] = []
  while (faltan.length > 0) {
    const anterior = pasos.at(-1)?.territorio
    const primeros = !anterior && faltan.some((t) => aMedias.has(t.id)) ? faltan.filter((t) => aMedias.has(t.id)) : faltan
    const [elegido] = primeros
      .map((territorio): Paso => ({ territorio, metros: anterior ? metrosEntreFiguras(figura(anterior), figura(territorio)) : desdeElLugar(territorio) }))
      .sort((a, b) => tramo(a) - tramo(b) || (anterior ? entreCentros(anterior, a.territorio) - entreCentros(anterior, b.territorio) : 0))
    pasos.push(elegido)
    faltan.splice(faltan.indexOf(elegido.territorio), 1)
  }
  return pasos
}
