import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { Polygon } from 'geojson'
import type { Territorio } from '../mapa/territorios'
import { personalesAbiertos, type Lugar, type TerritorioPersonal } from './salidas'
import type { Posicion } from './ubicacion'
import { COLOR_PERSONAL, acomodarNumeros, crearMapa, estaEnElMapa, ponerCartel } from '../mapa/crear'

const COLOR_OCUPADO = '#d97706'
const COLOR_YO = 'var(--yo)'
const LIBRE = { color: 'var(--territorio-borde)', fillColor: 'var(--territorio)', weight: 1.2, fillOpacity: 1, dashArray: undefined }

type Props = {
  territorios: Territorio[]
  /** Números de los territorios elegidos (se pintan en negro). */
  seleccionados: number[]
  /** Números de territorios que ya están tomados en otra salida: se pintan en naranja. */
  ocupados?: number[]
  /** Territorios personales: van en rojo y con el nombre. */
  personales?: TerritorioPersonal[]
  onTocarTerritorio?: (numero: number) => void
  lugares?: Lugar[]
  lugarElegido?: number | null
  onElegirLugar?: (id: number) => void
  /** Si es true, tocar el mapa marca un punto (para un lugar de encuentro nuevo). */
  marcandoPunto?: boolean
  onMarcarPunto?: (lat: number, lng: number) => void
  puntoNuevo?: { lat: number; lng: number } | null
  /** Acerca el mapa a lo elegido (territorios y lugar) cada vez que cambia. */
  acercarALoElegido?: boolean
  /** Dónde está el conductor: un punto azul que se va moviendo. */
  yo?: Posicion | null
  /** Cada vez que sube, el mapa se centra en el conductor. */
  centrarEnYo?: number
  className?: string
}

/** Mapa para armar una salida: tocar territorios para sumarlos o sacarlos y elegir el lugar de encuentro. */
export function MapaSalida({
  territorios,
  seleccionados,
  ocupados = [],
  personales = [],
  onTocarTerritorio,
  lugares = [],
  lugarElegido = null,
  onElegirLugar,
  marcandoPunto = false,
  onMarcarPunto,
  puntoNuevo = null,
  acercarALoElegido = false,
  yo = null,
  centrarEnYo = 0,
  className = 'h-[55vh] min-h-[360px] w-full rounded-[1.875rem]',
}: Props) {
  const contenedor = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capas = useRef(new Map<number, L.Polygon>())
  const capaLugares = useRef<L.LayerGroup | null>(null)
  const yaEncuadrado = useRef(false)
  const puntoYo = useRef<{ punto: L.CircleMarker; margen: L.Circle } | null>(null)
  const llamadas = useRef({ onTocarTerritorio, onElegirLugar, onMarcarPunto, marcandoPunto, seleccionadosAlInicio: seleccionados })
  useEffect(() => {
    llamadas.current = { ...llamadas.current, onTocarTerritorio, onElegirLugar, onMarcarPunto, marcandoPunto }
  }, [onTocarTerritorio, onElegirLugar, onMarcarPunto, marcandoPunto])

  useEffect(() => {
    if (!contenedor.current) return
    const { mapa: m, desarmar } = crearMapa(contenedor.current, 'topleft')
    m.on('click', (e: L.LeafletMouseEvent) => {
      const { marcandoPunto: marcando, onMarcarPunto: marcar } = llamadas.current
      if (marcando && marcar) marcar(redondear(e.latlng.lat), redondear(e.latlng.lng))
    })
    capaLugares.current = L.layerGroup().addTo(m)
    mapa.current = m
    const porNumero = capas.current
    return () => {
      desarmar()
      mapa.current = null
      puntoYo.current = null
      porNumero.clear()
    }
  }, [])

  // Los territorios.
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const grupo = L.featureGroup()
    capas.current.clear()
    for (const t of territorios) {
      const capa = L.polygon(anillo(t.limite), { ...LIBRE, className: 'territorio' })
      ponerCartel(capa, t.numero)
      capa.on('click', () => {
        if (!llamadas.current.marcandoPunto) llamadas.current.onTocarTerritorio?.(t.numero)
      })
      capa.addTo(grupo)
      capas.current.set(t.numero, capa)
    }
    grupo.addTo(m)
    if (territorios.length && !yaEncuadrado.current && !acercarALoElegido) {
      // Al cambiar una salida, arranca mostrando sus territorios; si no, todos.
      const elegidos = L.latLngBounds([])
      for (const n of llamadas.current.seleccionadosAlInicio) {
        const capa = capas.current.get(n)
        if (capa) elegidos.extend(capa.getBounds())
      }
      if (elegidos.isValid()) m.fitBounds(elegidos, { padding: [40, 40], maxZoom: 16 })
      else m.fitBounds(grupo.getBounds(), { padding: [10, 10] })
      yaEncuadrado.current = true
    }
    return () => {
      grupo.remove()
    }
  }, [territorios, acercarALoElegido])

  // Colores según lo elegido y lo ocupado.
  const nombres = [...personalesAbiertos(personales)].map(([n, p]) => [n, p.publicador] as const)
  const clave = JSON.stringify([seleccionados, ocupados, nombres])
  useEffect(() => {
    const elegidos = new Set(seleccionados)
    const tomados = new Set(ocupados)
    const deQuien = new Map(nombres)
    for (const [numero, capa] of capas.current) {
      ponerCartel(capa, numero, deQuien.get(numero))
      const trazo = capa.getElement()
      trazo?.classList.toggle('elegido', elegidos.has(numero))
      trazo?.classList.toggle('personal', deQuien.has(numero))
      if (elegidos.has(numero)) {
        capa.setStyle({ color: 'var(--primario)', fillColor: 'var(--primario)', weight: 4, fillOpacity: 0.88, dashArray: undefined })
        capa.bringToFront()
      } else if (deQuien.has(numero)) {
        capa.setStyle({ color: COLOR_PERSONAL, fillColor: COLOR_PERSONAL, weight: 2, fillOpacity: 0.75, dashArray: undefined })
      } else if (tomados.has(numero)) {
        capa.setStyle({ color: COLOR_OCUPADO, fillColor: COLOR_OCUPADO, weight: 2, fillOpacity: 0.15, dashArray: '6 4' })
      } else {
        capa.setStyle(LIBRE)
      }
    }
    const m = mapa.current
    if (!m) return
    const acomodar = () => acomodarNumeros(m, capas.current, elegidos, deQuien)
    acomodar()
    m.on('zoomend', acomodar)
    return () => {
      m.off('zoomend', acomodar)
    }
    // clave resume las tres listas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, territorios])

  // Lugares de encuentro.
  useEffect(() => {
    const capa = capaLugares.current
    if (!capa) return
    capa.clearLayers()
    for (const l of lugares) {
      if (l.lat == null || l.lng == null) continue
      const elegido = l.id === lugarElegido
      const marca = L.circleMarker([l.lat, l.lng], {
        radius: elegido ? 11 : 7,
        color: '#ffffff',
        weight: elegido ? 4 : 2,
        fillColor: elegido ? '#0c0c0f' : '#54565e',
        fillOpacity: 1,
        bubblingMouseEvents: false,
      })
      marca.bindTooltip(l.nombre, { permanent: elegido, direction: 'top', offset: [0, -8] })
      marca.on('click', () => llamadas.current.onElegirLugar?.(l.id))
      marca.addTo(capa)
    }
    if (puntoNuevo) {
      L.circleMarker([puntoNuevo.lat, puntoNuevo.lng], {
        radius: 11,
        color: '#ffffff',
        weight: 4,
        fillColor: '#0c0c0f',
        fillOpacity: 1,
        bubblingMouseEvents: false,
      })
        .bindTooltip('Lugar nuevo', { permanent: true, direction: 'top', offset: [0, -8] })
        .addTo(capa)
    }
  }, [lugares, lugarElegido, puntoNuevo])

  // Acercar a lo elegido (en "Mis salidas").
  const lugar = lugares.find((l) => l.id === lugarElegido)
  const claveEncuadre = `${seleccionados.join(',')}|${lugar?.lat},${lugar?.lng}|${territorios.length}`
  useEffect(() => {
    const m = mapa.current
    // Al marcar un punto nuevo el mapa se queda quieto: el dedo está justo ahí.
    if (!m || !acercarALoElegido || puntoNuevo) return
    const limites = L.latLngBounds([])
    for (const n of seleccionados) {
      const capa = capas.current.get(n)
      if (capa) limites.extend(capa.getBounds())
    }
    if (lugar?.lat != null && lugar.lng != null) limites.extend([lugar.lat, lugar.lng])
    if (limites.isValid()) m.fitBounds(limites, { padding: [30, 30], maxZoom: 17 })
    // claveEncuadre resume lo que importa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveEncuadre, acercarALoElegido])

  // Dónde está el conductor. La primera vez aleja el mapa lo justo para que se vea junto con el lugar de encuentro;
  // después solo se mueve el punto, para no correrle el mapa mientras lo mira.
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    if (!yo) {
      puntoYo.current?.punto.remove()
      puntoYo.current?.margen.remove()
      puntoYo.current = null
      return
    }
    if (puntoYo.current) {
      puntoYo.current.punto.setLatLng([yo.lat, yo.lng])
      puntoYo.current.margen.setLatLng([yo.lat, yo.lng]).setRadius(yo.precision)
      return
    }
    const margen = L.circle([yo.lat, yo.lng], { radius: yo.precision, color: COLOR_YO, weight: 1, fillOpacity: 0.12, interactive: false }).addTo(m)
    const punto = L.circleMarker([yo.lat, yo.lng], { radius: 9, color: '#ffffff', weight: 3, fillColor: COLOR_YO, fillOpacity: 1, interactive: false })
      .bindTooltip('Vos', { permanent: true, direction: 'bottom', offset: [0, 8] })
      .addTo(m)
    puntoYo.current = { punto, margen }
    // Fuera de Pinamar el punto no entra en el mapa: queda donde estaba.
    if (!estaEnElMapa(yo.lat, yo.lng)) return
    const vista = L.latLngBounds([[yo.lat, yo.lng]])
    if (lugar?.lat != null && lugar.lng != null) vista.extend([lugar.lat, lugar.lng])
    m.fitBounds(vista, { padding: [50, 50], maxZoom: 17 })
    // El lugar solo importa para el primer encuadre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yo])

  useEffect(() => {
    const m = mapa.current
    const donde = puntoYo.current?.punto.getLatLng()
    if (centrarEnYo && m && donde && estaEnElMapa(donde.lat, donde.lng)) m.setView(donde, Math.max(m.getZoom(), 17))
  }, [centrarEnYo])

  useEffect(() => {
    const zona = mapa.current?.getContainer()
    if (zona) zona.style.cursor = marcandoPunto ? 'crosshair' : ''
  }, [marcandoPunto])

  return (
    <div className={className}>
      <div ref={contenedor} className="h-full w-full rounded-[inherit]" aria-label="Mapa de la salida" />
    </div>
  )
}

function anillo(limite: Polygon): L.LatLng[] {
  const ring = limite.coordinates[0].map(([lng, lat]) => L.latLng(lat, lng))
  const [a, b] = [ring[0], ring[ring.length - 1]]
  return a && b && a.equals(b) ? ring.slice(0, -1) : ring
}

function redondear(x: number) {
  return Math.round(x * 1e6) / 1e6
}
