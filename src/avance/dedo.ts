import L from 'leaflet'
import { levantar, pasarPor, SIN_TRAZO, type Trazo } from './trazo'

/** Hasta acá (en píxeles) es un toque; más lejos, el dedo está pintando. */
const TOQUE = 8
/** Cada cuántos píxeles se mira qué hay debajo: un dedo rápido saltea manzanas. */
const PASO = 5
/** Cuántos puntos se ven de la estela. */
const ESTELA = 40

type Opciones = {
  activo: () => boolean
  /** La manzana que hay en un punto. Al pintar no cuentan los bordes, así andar por la calle no marca las dos veredas. */
  debajo: (p: L.Point, pintando: boolean) => string | null
  estaHecha: (clave: string) => boolean
  /** Si el dedo solo borra. Si no, se decide según por dónde arranca. */
  borrando: () => boolean
  /** Lo que se lleva pintado; null cuando termina. */
  onTrazo: (trazo: Trazo | null) => void
  onPintar: (claves: string[], hechas: boolean) => void
  onTocar: (clave: string, p: L.Point) => void
  estela: SVGPolylineElement
}

/**
 * Pintar con el dedo (o el mouse) sobre el mapa. Lo que empieza arriba de una manzana pinta; lo que empieza
 * afuera mueve el mapa, y con dos dedos se mueve y se acerca siempre.
 */
export function pintarConElDedo(mapa: L.Map, opciones: Opciones): () => void {
  const contenedor = mapa.getContainer()
  const dedos = new Set<number>()
  let actual: { id: number; clave: string; inicio: L.Point; ultimo: L.Point; trazo: Trazo | null; estela: L.Point[] } | null = null
  // Sin esto, el navegador se queda con el gesto para desplazar la página.
  contenedor.style.touchAction = 'none'

  function dibujarEstela(puntos: L.Point[]) {
    opciones.estela.setAttribute('points', puntos.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '))
  }

  function soltar() {
    if (!actual) return
    actual = null
    dibujarEstela([])
    opciones.onTrazo(null)
    mapa.dragging.enable()
  }

  function bajar(e: PointerEvent) {
    // Un primer dedo empieza de cero, por si se perdió el aviso de que otro se levantó.
    if (e.isPrimary) dedos.clear()
    dedos.add(e.pointerId)
    if (dedos.size > 1) return soltar()
    if (!opciones.activo() || e.button !== 0 || (e.target as Element).closest('.leaflet-control, .leaflet-marker-icon')) return
    const p = mapa.mouseEventToContainerPoint(e)
    const clave = opciones.debajo(p, false)
    if (!clave) return
    mapa.dragging.disable()
    actual = { id: e.pointerId, clave, inicio: p, ultimo: p, trazo: null, estela: [p] }
  }

  function mover(e: PointerEvent) {
    if (!actual || e.pointerId !== actual.id) return
    const p = mapa.mouseEventToContainerPoint(e)
    if (!actual.trazo) {
      if (p.distanceTo(actual.inicio) < TOQUE) return
      actual.trazo = pasarPor(opciones.borrando() ? { claves: [], hechas: false } : SIN_TRAZO, actual.clave, opciones.estaHecha)
      navigator.vibrate?.(8)
    }
    const antes = actual.trazo.claves.length
    const pasos = Math.max(1, Math.ceil(p.distanceTo(actual.ultimo) / PASO))
    for (let i = 1; i <= pasos; i++) {
      const clave = opciones.debajo(actual.ultimo.add(p.subtract(actual.ultimo).multiplyBy(i / pasos)), true)
      if (clave) actual.trazo = pasarPor(actual.trazo, clave, opciones.estaHecha)
    }
    if (actual.trazo.claves.length > antes) navigator.vibrate?.(8)
    actual.ultimo = p
    actual.estela = [...actual.estela, p].slice(-ESTELA)
    dibujarEstela(actual.estela)
    opciones.onTrazo(actual.trazo)
  }

  function levantarDedo(e: PointerEvent) {
    dedos.delete(e.pointerId)
    if (!actual || e.pointerId !== actual.id) return
    const { trazo, clave, inicio } = actual
    if (e.type === 'pointerup') {
      if (!trazo) opciones.onTocar(clave, inicio)
      else {
        const { claves, hechas } = levantar(trazo, opciones.estaHecha)
        if (claves.length > 0) opciones.onPintar(claves, hechas)
      }
    }
    soltar()
  }

  // En la captura: hay que decidir antes de que Leaflet empiece a mover el mapa.
  contenedor.addEventListener('pointerdown', bajar, true)
  window.addEventListener('pointermove', mover)
  window.addEventListener('pointerup', levantarDedo)
  window.addEventListener('pointercancel', levantarDedo)
  return () => {
    contenedor.removeEventListener('pointerdown', bajar, true)
    window.removeEventListener('pointermove', mover)
    window.removeEventListener('pointerup', levantarDedo)
    window.removeEventListener('pointercancel', levantarDedo)
  }
}
