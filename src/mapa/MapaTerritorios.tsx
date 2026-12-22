import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import L from 'leaflet'
import '@geoman-io/leaflet-geoman-free'
import '@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css'
import type { Polygon } from 'geojson'
import type { Territorio } from './territorios'
import type { Pintura } from './vistas'
import { borrarArista, moverArista, aristaCercana } from './aristas'
import { acomodarNumeros, crearMapa, ponerCartel } from './crear'

/** Qué hace un toque sobre el territorio que se está editando. */
export type Herramienta = 'vertices' | 'borrar-vertice' | 'mover-arista' | 'borrar-arista'

export type Edicion =
  | { tipo: 'nada' }
  /** Se puede tocar un territorio para elegirlo y editarlo. */
  | { tipo: 'elegir' }
  | { tipo: 'editar'; numero: number; herramienta: Herramienta }
  /** Se está dibujando un territorio nuevo (o redibujando uno quitado). */
  | { tipo: 'dibujar'; numero: number; herramienta: Herramienta }

export type ControlMapa = {
  /** El límite como quedó en el mapa, o null si todavía no se dibujó. */
  limite: () => Polygon | null
  /** Vuelve el territorio que se está editando a como estaba guardado. */
  deshacerCambios: () => void
}

type Props = {
  territorios: Territorio[]
  /** Número del territorio a mostrar de cerca, o null para ver todos. */
  enfocado: number | null
  onElegir: (numero: number) => void
  edicion?: Edicion
  /** Se llama cada vez que cambia la forma del territorio que se edita. */
  onCambio?: () => void
  control?: Ref<ControlMapa>
  /** Clases del contenedor (sobre todo, el alto). */
  className?: string
  /** De qué color va cada territorio. Que no cambie si no cambia nada: con cada una nueva se vuelve a pintar todo. */
  pintar: (t: Territorio) => Pintura
  /** Los territorios van con colores fuertes: de lejos se esconden los nombres de las calles. */
  pintado?: boolean
  /** De quién es cada territorio personal, por número: van en rojo y con el nombre. */
  personales?: ReadonlyMap<number, string>
  /** El menú, el buscador y la ficha flotan encima: al acercar, el territorio queda en la parte libre. */
  conCosasEncima?: boolean
}

const TOLERANCIA_PX = 16
const SIN_PERSONALES: ReadonlyMap<number, string> = new Map()

/** Mapa de OpenStreetMap con los límites de los territorios y su número. */
export function MapaTerritorios({
  territorios,
  enfocado,
  onElegir,
  edicion = { tipo: 'nada' },
  onCambio,
  control,
  className = 'h-[70vh] min-h-[420px] w-full rounded-[1.875rem]',
  pintar,
  pintado = false,
  personales = SIN_PERSONALES,
  conCosasEncima = false,
}: Props) {
  const contenedor = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capas = useRef(new Map<number, L.Polygon>())
  const yaEncuadrado = useRef(false)
  const dibujado = useRef<L.Polygon | null>(null)
  const [dibujos, setDibujos] = useState(0)
  const llamadas = useRef({ onElegir, onCambio, edicion, conCosasEncima })
  useEffect(() => {
    llamadas.current = { onElegir, onCambio, edicion, conCosasEncima }
  }, [onElegir, onCambio, edicion, conCosasEncima])

  useEffect(() => {
    if (!contenedor.current) return
    const { mapa: m, desarmar } = crearMapa(contenedor.current, 'bottomright')
    const porNumero = capas.current
    m.pm.setLang('es')
    mapa.current = m
    return () => {
      desarmar()
      mapa.current = null
      porNumero.clear()
    }
  }, [])

  // Dibuja los territorios.
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const grupo = L.featureGroup()
    capas.current.clear()
    for (const t of territorios) {
      const capa = L.polygon(anillo(t.limite), { className: 'territorio' })
      ponerCartel(capa, t.numero, personales.get(t.numero))
      capa.on('click', () => {
        const { edicion: e } = llamadas.current
        if (e.tipo === 'nada' || e.tipo === 'elegir') llamadas.current.onElegir(t.numero)
      })
      capa.addTo(grupo)
      capas.current.set(t.numero, capa)
    }
    grupo.addTo(m)
    if (territorios.length && !yaEncuadrado.current) {
      // Sin animación: Leaflet ignora otro movimiento mientras dura una, y se perdería una búsqueda rápida.
      m.fitBounds(grupo.getBounds(), { ...(llamadas.current.conCosasEncima ? margenes(m, false) : { padding: [10, 10] as L.PointTuple }), animate: false })
      yaEncuadrado.current = true
    }
    return () => {
      grupo.remove()
    }
  }, [territorios, personales])

  const numeroEditado = edicion.tipo === 'editar' || edicion.tipo === 'dibujar' ? edicion.numero : null

  // Pinta: al cambiar de vista o de territorio elegido solo cambian los colores.
  useEffect(() => {
    for (const t of territorios) {
      const capa = capas.current.get(t.numero)
      if (!capa) continue
      const p = pintar(t)
      capa.setStyle({ color: p.borde, weight: p.grosor, fillColor: p.relleno, fillOpacity: p.opacidad })
      const trazo = capa.getElement()
      trazo?.classList.toggle('elegido', t.numero === enfocado)
      trazo?.classList.toggle('personal', personales.has(t.numero))
      const numero = capa.getTooltip()?.getElement()
      if (p.letra) {
        numero?.style.setProperty('--numero', p.letra)
        numero?.style.setProperty('--numero-halo', 'transparent')
      } else {
        numero?.style.removeProperty('--numero')
        numero?.style.removeProperty('--numero-halo')
      }
    }
    // El borde del elegido va por encima de los de al lado.
    if (enfocado != null) capas.current.get(enfocado)?.bringToFront()
    mapa.current?.getContainer().classList.toggle('mapa-pintado', pintado)
    // Al terminar de editar un territorio, vuelve a su color.
  }, [territorios, personales, pintar, pintado, enfocado, numeroEditado])

  // Acerca el territorio elegido.
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const acomodar = () => acomodarNumeros(m, capas.current, new Set(enfocado != null ? [enfocado] : []), personales)
    acomodar()
    m.on('zoomend', acomodar)
    const capa = enfocado != null ? capas.current.get(enfocado) : undefined
    if (capa) m.fitBounds(capa.getBounds(), { ...(llamadas.current.conCosasEncima ? margenes(m, true) : { padding: [30, 30] as L.PointTuple }), maxZoom: 18 })
    return () => {
      m.off('zoomend', acomodar)
    }
  }, [enfocado, territorios, personales])

  // El polígono que se está editando: uno existente o el que se dibujó.
  const herramienta = edicion.tipo === 'editar' || edicion.tipo === 'dibujar' ? edicion.herramienta : null
  const capaEditada = () => (edicion.tipo === 'editar' ? (capas.current.get(edicion.numero) ?? null) : edicion.tipo === 'dibujar' ? dibujado.current : null)

  useImperativeHandle(control, () => ({
    limite: () => {
      const capa = capaEditada()
      if (!capa) return null
      const ring = (capa.getLatLngs()[0] as L.LatLng[]).map((p) => [redondear(p.lng), redondear(p.lat)])
      return { type: 'Polygon', coordinates: [[...ring, ring[0]]] }
    },
    deshacerCambios: () => {
      if (edicion.tipo === 'editar') {
        const t = territorios.find((x) => x.numero === edicion.numero)
        const capa = capas.current.get(edicion.numero)
        if (t && capa) {
          capa.pm.disable()
          capa.setLatLngs(anillo(t.limite))
          habilitarEdicion(capa, herramienta ?? 'vertices')
        }
      } else if (edicion.tipo === 'dibujar') {
        dibujado.current?.remove()
        dibujado.current = null
        setDibujos((n) => n + 1)
        mapa.current?.pm.enableDraw('Polygon', OPCIONES_DIBUJO)
      }
    },
  }))

  function habilitarEdicion(capa: L.Polygon, h: Herramienta) {
    if (h === 'vertices' || h === 'borrar-vertice') {
      capa.pm.enable({
        snappable: true,
        snapDistance: 15,
        allowSelfIntersection: false,
        draggable: false,
        removeVertexOn: h === 'borrar-vertice' ? 'click' : 'contextmenu',
        hideMiddleMarkers: h === 'borrar-vertice',
      })
    }
  }

  // Dibujar un territorio nuevo.
  useEffect(() => {
    const m = mapa.current
    if (!m || edicion.tipo !== 'dibujar') return
    if (!dibujado.current) m.pm.enableDraw('Polygon', OPCIONES_DIBUJO)
    const alCrear = (e: { layer: L.Layer }) => {
      const capa = e.layer as L.Polygon
      capa.setStyle({ color: 'var(--yo)', weight: 3, fillColor: 'var(--yo)', fillOpacity: 0.2 })
      dibujado.current = capa
      setDibujos((n) => n + 1)
      llamadas.current.onCambio?.()
    }
    m.on('pm:create', alCrear)
    return () => {
      m.off('pm:create', alCrear)
      m.pm.disableDraw()
    }
  }, [edicion.tipo, numeroEditado])

  // Al terminar de dibujar (o al salir), se borra el polígono dibujado.
  useEffect(() => {
    if (edicion.tipo === 'dibujar') return
    dibujado.current?.remove()
    dibujado.current = null
  }, [edicion.tipo])

  // Activa la herramienta elegida sobre el territorio que se edita.
  useEffect(() => {
    const m = mapa.current
    const capa = capaEditada()
    if (!m || !capa || !herramienta) return
    capa.bringToFront()
    capa.setStyle({ weight: 4, fillOpacity: 0.3 })
    habilitarEdicion(capa, herramienta)
    const avisar = () => llamadas.current.onCambio?.()
    capa.on('pm:edit pm:vertexremoved pm:vertexadded', avisar)

    const zona = m.getContainer()
    let arrastre: { i: number; desde: L.LatLng; original: L.LatLng[] } | null = null
    const latlngDe = (e: PointerEvent | MouseEvent) => m.mouseEventToLatLng(e as MouseEvent)
    const puntos = () => capa.getLatLngs()[0] as L.LatLng[]
    const buscar = (e: PointerEvent | MouseEvent) =>
      aristaCercana(
        puntos().map((p) => m.latLngToContainerPoint(p)),
        m.mouseEventToContainerPoint(e as MouseEvent),
        TOLERANCIA_PX,
      )

    const alApretar = (e: PointerEvent) => {
      if (herramienta !== 'mover-arista') return
      const i = buscar(e)
      if (i == null) return
      e.preventDefault()
      e.stopPropagation()
      zona.setPointerCapture(e.pointerId)
      m.dragging.disable()
      arrastre = { i, desde: latlngDe(e), original: puntos().map((p) => L.latLng(p.lat, p.lng)) }
    }
    const alMover = (e: PointerEvent) => {
      if (!arrastre) return
      const a = latlngDe(e)
      capa.setLatLngs(moverArista(arrastre.original, arrastre.i, a.lat - arrastre.desde.lat, a.lng - arrastre.desde.lng))
    }
    const alSoltar = (e: PointerEvent) => {
      if (!arrastre) return
      arrastre = null
      if (zona.hasPointerCapture(e.pointerId)) zona.releasePointerCapture(e.pointerId)
      m.dragging.enable()
      avisar()
    }
    const alTocar = (e: L.LeafletMouseEvent) => {
      if (herramienta !== 'borrar-arista') return
      const i = buscar(e.originalEvent)
      if (i == null) return
      const nuevo = borrarArista(puntos(), i)
      if (nuevo) {
        capa.setLatLngs(nuevo)
        avisar()
      }
    }
    zona.addEventListener('pointerdown', alApretar, true)
    zona.addEventListener('pointermove', alMover)
    zona.addEventListener('pointerup', alSoltar)
    zona.addEventListener('pointercancel', alSoltar)
    m.on('click', alTocar)
    zona.style.cursor = herramienta === 'mover-arista' ? 'move' : herramienta === 'borrar-arista' ? 'crosshair' : ''

    return () => {
      capa.off('pm:edit pm:vertexremoved pm:vertexadded', avisar)
      capa.pm.disable()
      zona.removeEventListener('pointerdown', alApretar, true)
      zona.removeEventListener('pointermove', alMover)
      zona.removeEventListener('pointerup', alSoltar)
      zona.removeEventListener('pointercancel', alSoltar)
      m.off('click', alTocar)
      m.dragging.enable()
      zona.style.cursor = ''
    }
    // capaEditada depende de edicion; se vuelve a armar cuando cambia el territorio o la herramienta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numeroEditado, herramienta, territorios, edicion.tipo, dibujos, pintar, personales])

  // Leaflet le agrega sus propias clases al div del mapa; si React le cambiara el className las borraría
  // (y, entre otras cosas, el fondo de calles dejaría de verse). Por eso el tamaño va en un div de afuera.
  return (
    <div className={`${className} isolate`}>
      <div ref={contenedor} className="h-full w-full rounded-[inherit]" aria-label="Mapa de territorios" />
    </div>
  )
}

const OPCIONES_DIBUJO = { snappable: true, snapDistance: 15, allowSelfIntersection: false, continueDrawing: false }

/** Lo que tapan el menú, el buscador y, si está abierta, la ficha del territorio. */
function margenes(m: L.Map, conFicha: boolean): L.FitBoundsOptions {
  const { x: ancho, y: alto } = m.getSize()
  if (ancho >= 768) return { paddingTopLeft: [110, 100], paddingBottomRight: [conFicha ? 420 : 70, 40] }
  return { paddingTopLeft: [15, 80], paddingBottomRight: [15, conFicha ? alto * 0.52 + 95 : 100] }
}

function anillo(limite: Polygon): L.LatLng[] {
  const ring = limite.coordinates[0].map(([lng, lat]) => L.latLng(lat, lng))
  const [a, b] = [ring[0], ring[ring.length - 1]]
  return a && b && a.equals(b) ? ring.slice(0, -1) : ring
}

function redondear(x: number) {
  return Math.round(x * 1e7) / 1e7
}
