import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Punto } from '../calles/calles'
import { contiene, correr, largoDe, puntoA, recortar, sentidoDe, type Manzana } from '../calles/manzanas'
import type { Paso } from '../recorrido/recorrido'
import type { Lugar } from '../salidas/salidas'
import type { Posicion } from '../salidas/ubicacion'
import { claveCuadra, type NoVisitar } from './avance'
import { COLOR_ANTERIOR, COLOR_FALTA, COLOR_HECHA, COLOR_NO_VISITAR, COLOR_RECORRIDO, COLOR_YO } from './colores'
import type { TerritorioEnSalida } from './useAvance'
import { desarmarMapa } from '../mapa/desarmar'

/** Más lejos que esto las cuadras quedan muy juntas para el dedo: se marca la manzana entera. */
const ZOOM_CUADRAS = 17

type Props = {
  territorios: TerritorioEnSalida[]
  lugar: Lugar | null
  noVisitar: NoVisitar[]
  /** Tocar una manzana la marca entera; con el mapa cerca, tocar un lado marca solo esa cuadra. Sin esto, el mapa es para mirar. */
  onTocarManzana?: (territorioId: number, manzana: Manzana) => void
  onTocarCuadra?: (territorioId: number, manzana: Manzana, clave: string) => void
  onTocarNoVisitar?: (n: NoVisitar) => void
  /** Tocar el mapa marca un punto en lugar de una manzana. */
  marcandoPunto?: boolean
  onMarcarPunto?: (lat: number, lng: number) => void
  punto?: { lat: number; lng: number } | null
  /** El recorrido sugerido: una línea con sus pasos numerados. */
  recorrido?: Paso[] | null
  /** Dónde está el conductor. */
  yo?: Posicion | null
  className?: string
}

/** Las manzanas de la salida con sus cuadras: hechas, pendientes y las que quedaron de antes. */
export function MapaAvance(props: Props) {
  const { territorios, lugar, noVisitar, marcandoPunto = false, punto = null, yo = null, recorrido = null, className = 'h-[60vh] min-h-[360px] w-full rounded-2xl' } = props
  const contenedor = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capaPuntos = useRef<L.LayerGroup | null>(null)
  const capaRecorrido = useRef<L.LayerGroup | null>(null)
  const capaYo = useRef<L.LayerGroup | null>(null)
  const formas = useRef(new Map<string, { relleno: L.Polygon; lados: Map<string, L.Polyline> }>())
  const llamadas = useRef(props)
  useEffect(() => {
    llamadas.current = props
  })

  useEffect(() => {
    if (!contenedor.current) return
    const m = L.map(contenedor.current, { zoomControl: true })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 20,
      maxNativeZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m)
    m.setView([-37.1, -56.86], 14)
    m.on('click', (e: L.LeafletMouseEvent) => {
      const { marcandoPunto: marcando, onMarcarPunto } = llamadas.current
      if (marcando) onMarcarPunto?.(redondear(e.latlng.lat), redondear(e.latlng.lng))
    })
    capaPuntos.current = L.layerGroup().addTo(m)
    capaRecorrido.current = L.layerGroup().addTo(m)
    capaYo.current = L.layerGroup().addTo(m)
    mapa.current = m
    const observador = new ResizeObserver(() => m.invalidateSize())
    observador.observe(contenedor.current)
    return () => {
      observador.disconnect()
      desarmarMapa(m)
      mapa.current = null
    }
  }, [])

  // Las formas se dibujan una vez; al marcar solo cambian los colores.
  const claveFormas = territorios.map((t) => `${t.territorio.id}:${t.total}:${t.manzanas.length}`).join('|')
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const grupo = L.featureGroup()
    const porClave = formas.current
    porClave.clear()
    for (const { territorio, manzanas } of llamadas.current.territorios) {
      L.polygon(territorio.limite.coordinates[0].map(aLatLng), { color: '#1e3a8a', weight: 3, fill: false, interactive: false, className: 'limite-territorio' })
        .bindTooltip(String(territorio.numero), { permanent: true, direction: 'center', className: 'numero-territorio' })
        .addTo(grupo)
      // El resto (sin forma propia) va abajo, para que las manzanas enteras se puedan tocar.
      for (const manzana of [...manzanas].sort((a, b) => Number(b.clave === 'resto') - Number(a.clave === 'resto'))) {
        const tocar = (accion: () => void) => (e: L.LeafletMouseEvent) => {
          if (llamadas.current.marcandoPunto) return
          L.DomEvent.stopPropagation(e)
          accion()
        }
        const relleno = L.polygon(manzana.contorno.map(aLatLng), { stroke: false, fillOpacity: 0.2 })
          .on('click', tocar(() => llamadas.current.onTocarManzana?.(territorio.id, manzana)))
          .addTo(grupo)
        const lados = new Map<string, L.Polyline>()
        const signo = sentidoDe(manzana.contorno)
        for (const c of manzana.cuadras) {
          // Corrida hacia adentro: la vereda de enfrente es de otra manzana.
          const linea = c.clave === 'zona' ? c.linea : recortar(correr(c.linea, 6, manzana.clave === 'resto' ? ladoAdentro(c.linea, territorio.limite.coordinates[0] as Punto[]) : signo), 7)
          const visible = L.polyline(linea.map(aLatLng), { weight: 6, interactive: false }).addTo(grupo)
          L.polyline(linea.map(aLatLng), { weight: 20, opacity: 0 })
            .on('click', tocar(() => {
              if (m.getZoom() >= ZOOM_CUADRAS) llamadas.current.onTocarCuadra?.(territorio.id, manzana, c.clave)
              else llamadas.current.onTocarManzana?.(territorio.id, manzana)
            }))
            .addTo(grupo)
          lados.set(claveCuadra(manzana, c), visible)
        }
        porClave.set(`${territorio.id}/${manzana.clave}`, { relleno, lados })
      }
    }
    grupo.addTo(m)
    const limites = grupo.getBounds()
    if (limites.isValid()) m.fitBounds(limites, { padding: [20, 20], maxZoom: 18 })
    return () => {
      grupo.remove()
    }
  }, [claveFormas])

  useEffect(() => {
    for (const { territorio, manzanas, hechas, faltaron } of territorios) {
      for (const manzana of manzanas) {
        const forma = formas.current.get(`${territorio.id}/${manzana.clave}`)
        if (!forma) continue
        const color = (clave: string) => (hechas.has(clave) ? COLOR_HECHA : faltaron?.cuadras.has(clave) ? COLOR_ANTERIOR : COLOR_FALTA)
        for (const [clave, linea] of forma.lados) linea.setStyle({ color: color(clave), opacity: hechas.has(clave) ? 1 : 0.75 })
        const claves = [...forma.lados.keys()]
        const lista = claves.every((c) => hechas.has(c))
        const pendiente = claves.find((c) => !hechas.has(c) && faltaron?.cuadras.has(c))
        forma.relleno.setStyle({ fillColor: lista ? COLOR_HECHA : color(pendiente ?? ''), fillOpacity: manzana.clave === 'resto' ? (lista ? 0.25 : 0.03) : lista ? 0.45 : 0.12 })
      }
    }
  }, [territorios, claveFormas])

  useEffect(() => {
    const capa = capaPuntos.current
    if (!capa) return
    capa.clearLayers()
    if (lugar?.lat != null && lugar.lng != null) {
      L.circleMarker([lugar.lat, lugar.lng], { radius: 10, color: '#ffffff', weight: 2, fillColor: '#1f2937', fillOpacity: 1, interactive: false })
        .bindTooltip(lugar.nombre, { permanent: true, direction: 'top', offset: [0, -8] })
        .addTo(capa)
    }
    for (const n of noVisitar) {
      if (n.lat == null || n.lng == null) continue
      L.marker([n.lat, n.lng], { icon: icono('✕', COLOR_NO_VISITAR), title: `No visitar: ${n.direccion}`, bubblingMouseEvents: false })
        .on('click', () => llamadas.current.onTocarNoVisitar?.(n))
        .addTo(capa)
    }
    if (punto) L.marker([punto.lat, punto.lng], { icon: icono('?', '#111827'), interactive: false }).addTo(capa)
  }, [lugar, noVisitar, punto])

  useEffect(() => {
    const capa = capaRecorrido.current
    if (!capa) return
    capa.clearLayers()
    if (!recorrido?.length) return
    // Por el medio de la calle, entre las cuadras de los dos lados.
    const entera = recorrido.flatMap((p) => p.linea.map(aLatLng))
    L.polyline(entera, { color: '#ffffff', weight: 6, opacity: 0.9, interactive: false }).addTo(capa)
    for (const p of recorrido)
      L.polyline(p.linea.map(aLatLng), { color: COLOR_RECORRIDO, weight: 3, dashArray: p.dePaso ? '4 6' : undefined, interactive: false }).addTo(capa)
    recorrido.forEach((p, i) =>
      // Lo que se repite va corrido, para no tapar el número de la primera vez.
      L.marker(aLatLng(puntoA(p.linea, largoDe(p.linea) * (p.dePaso ? 0.3 : 0.5))), { icon: numero(i + 1, p.dePaso), interactive: false, zIndexOffset: 500 - i }).addTo(capa),
    )
    mapa.current?.fitBounds(L.latLngBounds(entera), { padding: [25, 25], maxZoom: 18 })
  }, [recorrido])

  useEffect(() => {
    const capa = capaYo.current
    if (!capa) return
    capa.clearLayers()
    if (!yo) return
    L.circle([yo.lat, yo.lng], { radius: yo.precision, color: COLOR_YO, weight: 1, fillOpacity: 0.12, interactive: false }).addTo(capa)
    L.circleMarker([yo.lat, yo.lng], { radius: 9, color: '#ffffff', weight: 3, fillColor: COLOR_YO, fillOpacity: 1, interactive: false }).addTo(capa)
  }, [yo])

  useEffect(() => {
    const zona = mapa.current?.getContainer()
    if (zona) zona.style.cursor = marcandoPunto ? 'crosshair' : ''
  }, [marcandoPunto])

  return (
    <div className={`${className} relative z-0`}>
      <div ref={contenedor} className="h-full w-full rounded-[inherit]" aria-label="Mapa de las cuadras" />
    </div>
  )
}

function icono(texto: string, color: string): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [26, 26],
    html: `<span style="display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:${color};color:#fff;border:2px solid #fff;font:700 14px sans-serif;box-shadow:0 1px 3px #0006">${texto}</span>`,
  })
}

function numero(n: number, dePaso: boolean): L.DivIcon {
  const [fondo, letra] = dePaso ? ['#fff', COLOR_RECORRIDO] : [COLOR_RECORRIDO, '#fff']
  return L.divIcon({
    className: '',
    iconSize: [20, 20],
    html: `<span style="display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:${fondo};color:${letra};border:1px solid ${letra};font:700 11px sans-serif">${n}</span>`,
  })
}

/** De qué lado de la calle queda el territorio. */
function ladoAdentro(linea: Punto[], limite: Punto[]): 1 | -1 {
  const izquierda = correr(linea, 8, 1)
  const medio = Math.floor((izquierda.length - 1) / 2)
  const p: Punto = [(izquierda[medio][0] + izquierda[medio + 1][0]) / 2, (izquierda[medio][1] + izquierda[medio + 1][1]) / 2]
  return contiene(limite, p) ? 1 : -1
}

const aLatLng = ([lng, lat]: number[]): L.LatLngTuple => [lat, lng]
const redondear = (x: number) => Math.round(x * 1e6) / 1e6
