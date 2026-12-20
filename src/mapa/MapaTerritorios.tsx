import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { colorDe, type Territorio } from './territorios'

type Props = {
  territorios: Territorio[]
  /** Número del territorio a mostrar de cerca, o null para ver todos. */
  enfocado: number | null
  onElegir: (numero: number) => void
}

/** Mapa de OpenStreetMap con los límites de los territorios y su número. */
export function MapaTerritorios({ territorios, enfocado, onElegir }: Props) {
  const contenedor = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capas = useRef(new Map<number, L.GeoJSON>())
  const elegir = useRef(onElegir)
  useEffect(() => {
    elegir.current = onElegir
  }, [onElegir])

  useEffect(() => {
    if (!contenedor.current) return
    const m = L.map(contenedor.current, { zoomControl: true })
    const porNumero = capas.current
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    mapa.current = m
    return () => {
      m.remove()
      mapa.current = null
      porNumero.clear()
    }
  }, [])

  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const grupo = L.featureGroup()
    capas.current.clear()
    for (const t of territorios) {
      const color = colorDe(t.numero)
      const capa = L.geoJSON(t.limite, { style: { color, weight: 2, fillColor: color, fillOpacity: 0.18 } })
      capa.bindTooltip(String(t.numero), { permanent: true, direction: 'center', className: 'numero-territorio' })
      capa.on('click', () => elegir.current(t.numero))
      capa.addTo(grupo)
      capas.current.set(t.numero, capa)
    }
    grupo.addTo(m)
    if (territorios.length) m.fitBounds(grupo.getBounds(), { padding: [10, 10] })
    return () => {
      grupo.remove()
    }
  }, [territorios])

  useEffect(() => {
    const m = mapa.current
    if (!m) return
    for (const [numero, capa] of capas.current) {
      capa.setStyle({ weight: numero === enfocado ? 5 : 2, fillOpacity: numero === enfocado ? 0.35 : 0.18 })
    }
    const capa = enfocado != null ? capas.current.get(enfocado) : undefined
    if (capa) m.fitBounds(capa.getBounds(), { padding: [30, 30], maxZoom: 17 })
  }, [enfocado])

  return <div ref={contenedor} className="h-[70vh] min-h-[420px] w-full rounded-2xl" aria-label="Mapa de territorios" />
}
