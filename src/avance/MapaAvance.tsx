import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { Punto } from '../calles/calles'
import { contiene, correr, largoDe, puntoA, recortar, sentidoDe, type Manzana } from '../calles/manzanas'
import type { Paso } from '../recorrido/recorrido'
import type { Lugar } from '../salidas/salidas'
import type { Posicion } from '../salidas/ubicacion'
import { claveCuadra, type NoVisitar } from './avance'
import { COLOR_ANTERIOR, COLOR_FALTA, COLOR_HECHA, COLOR_NO_VISITAR, COLOR_YO } from './colores'
import { pintarConElDedo } from './dedo'
import type { TerritorioEnSalida } from './useAvance'
import { crearMapa } from '../mapa/crear'

/** Más lejos que esto las cuadras quedan muy juntas para el dedo: se marca la manzana entera. */
const ZOOM_CUADRAS = 17
/** Lo cerca que hay que tocar de un lado, en píxeles, para marcar esa cuadra sola. */
const CERCA_DEL_LADO = 16
/** Metros que se deja libre la calle alrededor de cada manzana. */
const VEREDA = 5

type Props = {
  territorios: TerritorioEnSalida[]
  lugar: Lugar | null
  noVisitar: NoVisitar[]
  /** Pasar el dedo pinta manzanas enteras (o las borra). Sin esto, el mapa es para mirar. */
  onPintar?: (manzanas: { territorioId: number; manzana: Manzana }[], hechas: boolean) => void
  /** Tocar una manzana la marca entera; con el mapa cerca, tocar un lado marca solo esa cuadra. */
  onTocar?: (territorioId: number, manzana: Manzana, cuadra?: string) => void
  /** Si el mapa está tan cerca que se pueden tocar las cuadras. */
  onCerca?: (cerca: boolean) => void
  onTocarNoVisitar?: (n: NoVisitar) => void
  /** Tocar el mapa marca un punto en lugar de una manzana. */
  marcandoPunto?: boolean
  onMarcarPunto?: (lat: number, lng: number) => void
  punto?: { lat: number; lng: number } | null
  /** El recorrido sugerido: una línea con sus pasos numerados. */
  recorrido?: Paso[] | null
  /** Dónde está el conductor. */
  yo?: Posicion | null
  /** Lo que tapan los paneles de cada lado, en píxeles, para acomodar el mapa en lo que queda a la vista. */
  tapado?: () => { arriba: number; derecha: number; abajo: number; izquierda: number }
}

type Forma = {
  territorioId: number
  manzana: Manzana
  /** El resto no es una manzana: es la parte del territorio que no cubre ninguna. */
  resto: boolean
  relleno: L.Polygon
  lados: Map<string, L.Polyline>
}

/** Las manzanas de la salida, que se pintan pasando el dedo. */
export function MapaAvance(props: Props) {
  const { territorios, lugar, noVisitar, marcandoPunto = false, punto = null, yo = null, recorrido = null } = props
  const contenedor = useRef<HTMLDivElement>(null)
  const estela = useRef<SVGPolylineElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capaPuntos = useRef<L.LayerGroup | null>(null)
  const capaRecorrido = useRef<L.LayerGroup | null>(null)
  const capaYo = useRef<L.LayerGroup | null>(null)
  const formas = useRef(new Map<string, Forma>())
  const llamadas = useRef(props)
  useEffect(() => {
    llamadas.current = props
  })

  useEffect(() => {
    if (!contenedor.current || !estela.current) return
    const { mapa: m, desarmar } = crearMapa(contenedor.current, 'topright')
    // Tocar dos manzanas seguidas no es acercar.
    m.doubleClickZoom.disable()
    m.on('click', (e: L.LeafletMouseEvent) => {
      const { marcandoPunto: marcando, onMarcarPunto } = llamadas.current
      if (marcando) onMarcarPunto?.(redondear(e.latlng.lat), redondear(e.latlng.lng))
    })
    const avisarCerca = () => llamadas.current.onCerca?.(m.getZoom() >= ZOOM_CUADRAS)
    m.on('zoomend', avisarCerca)

    const estaHecha = (clave: string) => {
      const forma = formas.current.get(clave)
      const hechas = llamadas.current.territorios.find((t) => t.territorio.id === forma?.territorioId)?.hechas
      return !!forma && !!hechas && [...forma.lados.keys()].every((c) => hechas.has(c))
    }
    const dejarDePintar = pintarConElDedo(m, {
      activo: () => !llamadas.current.marcandoPunto && !!llamadas.current.onPintar,
      debajo: (p, pintando) => buscarForma(m, formas.current, p, pintando),
      estaHecha,
      onTrazo: (trazo) => {
        pintarFormas(formas.current, llamadas.current.territorios)
        if (trazo && trazo.hechas !== null) for (const clave of trazo.claves) pintarForma(formas.current.get(clave)!, trazo.hechas)
      },
      onPintar: (claves, hechas) => llamadas.current.onPintar?.(claves.map((c) => formas.current.get(c)!), hechas),
      onTocar: (clave, p) => {
        const { territorioId, manzana, lados } = formas.current.get(clave)!
        llamadas.current.onTocar?.(territorioId, manzana, m.getZoom() >= ZOOM_CUADRAS ? ladoTocado(m, manzana, lados, p) : undefined)
      },
      estela: estela.current,
    })
    capaPuntos.current = L.layerGroup().addTo(m)
    capaRecorrido.current = L.layerGroup().addTo(m)
    capaYo.current = L.layerGroup().addTo(m)
    mapa.current = m
    return () => {
      dejarDePintar()
      desarmar()
      mapa.current = null
    }
  }, [])

  /** Muestra algo entero en la parte del mapa que no tapan los paneles. */
  function encuadrar(limites: L.LatLngBounds) {
    const { arriba, derecha, abajo, izquierda } = llamadas.current.tapado?.() ?? { arriba: 0, derecha: 0, abajo: 0, izquierda: 0 }
    mapa.current?.fitBounds(limites, { paddingTopLeft: [izquierda + 18, arriba + 18], paddingBottomRight: [derecha + 18, abajo + 18], maxZoom: 18 })
  }

  // Las formas se dibujan una vez; al marcar solo cambian los colores.
  const claveFormas = territorios.map((t) => `${t.territorio.id}:${t.total}:${t.manzanas.length}`).join('|')
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    const grupo = L.featureGroup()
    const porClave = formas.current
    porClave.clear()
    for (const { territorio, manzanas } of llamadas.current.territorios) {
      const limite = territorio.limite.coordinates[0] as Punto[]
      for (const manzana of manzanas) {
        const resto = manzana.clave === 'resto'
        const enteras = manzanas.filter((x) => x !== manzana)
        const relleno = L.polygon(resto ? [limite, ...enteras.map((x) => x.contorno)].map((c) => c.map(aLatLng)) : achicar(manzana.contorno).map(aLatLng), {
          stroke: !resto,
          color: 'var(--manzana-borde)',
          weight: 1.5,
          className: 'territorio',
          interactive: false,
        }).addTo(grupo)
        const lados = new Map<string, L.Polyline>()
        const signo = sentidoDe(manzana.contorno)
        for (const c of manzana.cuadras) {
          // Corrida hacia adentro: la vereda de enfrente es de otra manzana.
          const linea = c.clave === 'zona' ? c.linea : recortar(correr(c.linea, VEREDA + 2, resto ? ladoAdentro(c.linea, limite) : signo), 9)
          lados.set(claveCuadra(manzana, c), L.polyline(linea.map(aLatLng), { weight: 6, interactive: false }).addTo(grupo))
        }
        porClave.set(`${territorio.id}/${manzana.clave}`, { territorioId: territorio.id, manzana, resto, relleno, lados })
      }
      L.polygon(limite.map(aLatLng), { color: 'var(--texto)', weight: 2.5, fill: false, interactive: false })
        .bindTooltip(String(territorio.numero), { permanent: true, direction: 'center', className: 'numero-territorio numero-pildora' })
        .addTo(grupo)
    }
    grupo.addTo(m)
    const limites = grupo.getBounds()
    if (limites.isValid()) encuadrar(limites)
    return () => {
      grupo.remove()
    }
  }, [claveFormas])

  useEffect(() => pintarFormas(formas.current, territorios), [territorios, claveFormas])

  useEffect(() => {
    const capa = capaPuntos.current
    if (!capa) return
    capa.clearLayers()
    if (lugar?.lat != null && lugar.lng != null) {
      L.circleMarker([lugar.lat, lugar.lng], { radius: 9, color: 'var(--texto)', weight: 4, fillColor: 'var(--tarjeta)', fillOpacity: 1, interactive: false })
        .bindTooltip(lugar.nombre, { permanent: true, direction: 'top', offset: [0, -10], className: 'numero-territorio numero-pildora' })
        .addTo(capa)
    }
    for (const n of noVisitar) {
      if (n.lat == null || n.lng == null) continue
      L.marker([n.lat, n.lng], { icon: icono('✕', COLOR_NO_VISITAR), title: `No visitar: ${n.direccion}`, bubblingMouseEvents: false })
        .on('click', () => llamadas.current.onTocarNoVisitar?.(n))
        .addTo(capa)
    }
    if (punto) L.marker([punto.lat, punto.lng], { icon: icono('?', '#0c0c0f'), interactive: false }).addTo(capa)
  }, [lugar, noVisitar, punto])

  useEffect(() => {
    const capa = capaRecorrido.current
    if (!capa) return
    capa.clearLayers()
    if (!recorrido?.length) return
    // Por el medio de la calle, entre las cuadras de los dos lados.
    const entera = recorrido.flatMap((p) => p.linea.map(aLatLng))
    L.polyline(entera, { color: '#ffffff', weight: 8, opacity: 0.9, interactive: false }).addTo(capa)
    for (const p of recorrido)
      L.polyline(p.linea.map(aLatLng), { color: COLOR_YO, weight: 4, dashArray: p.dePaso ? '4 6' : undefined, interactive: false }).addTo(capa)
    recorrido.forEach((p, i) =>
      // Lo que se repite va corrido, para no tapar el número de la primera vez.
      L.marker(aLatLng(puntoA(p.linea, largoDe(p.linea) * (p.dePaso ? 0.3 : 0.5))), { icon: numero(i + 1, p.dePaso), interactive: false, zIndexOffset: 500 - i }).addTo(capa),
    )
    encuadrar(L.latLngBounds(entera))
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
    <div className="absolute inset-0 z-0 select-none">
      <div ref={contenedor} className="h-full w-full" aria-label="Mapa de las manzanas" />
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-[600] h-full w-full">
        <polyline ref={estela} fill="none" stroke={COLOR_YO} strokeWidth="18" strokeOpacity="0.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

/** Pinta cada manzana según lo que se hizo. */
function pintarFormas(formas: Map<string, Forma>, territorios: TerritorioEnSalida[]) {
  const porId = new Map(territorios.map((t) => [t.territorio.id, t]))
  for (const forma of formas.values()) {
    const { hechas, faltaron } = porId.get(forma.territorioId) ?? {}
    pintarForma(forma, (c) => hechas?.has(c) ?? false, (c) => faltaron?.cuadras.has(c) ?? false)
  }
}

function pintarForma({ resto, relleno, lados }: Forma, hechas: boolean | ((cuadra: string) => boolean), faltaron: (cuadra: string) => boolean = () => false) {
  const claves = [...lados.keys()]
  const hecha = (c: string) => (typeof hechas === 'boolean' ? hechas : hechas(c))
  const entera = claves.every(hecha)
  const anterior = !entera && claves.some((c) => !hecha(c) && faltaron(c))
  relleno.setStyle({
    fillColor: entera ? COLOR_HECHA : anterior ? COLOR_ANTERIOR : COLOR_FALTA,
    fillOpacity: entera ? (resto ? 0.75 : 0.94) : anterior ? 0.22 : resto ? 0 : 1,
  })
  for (const [clave, linea] of lados) {
    // Con la manzana entera pintada, o sin nada para contar, los lados sobran.
    const color = hecha(clave) ? COLOR_HECHA : faltaron(clave) ? COLOR_ANTERIOR : resto ? 'var(--control)' : null
    linea.setStyle({ color: color ?? COLOR_FALTA, opacity: color && !entera ? 1 : 0 })
  }
}

/** La manzana que hay en un punto de la pantalla. */
function buscarForma(mapa: L.Map, formas: Map<string, Forma>, p: L.Point, sinBordes: boolean): string | null {
  const { lat, lng } = mapa.containerPointToLatLng(p)
  const metros = mapa.distance([lat, lng], mapa.containerPointToLatLng(p.add([10, 0]))) / 10
  const borde = Math.max(4, (VEREDA + 1) / metros)
  const lejosDe = (contorno: Punto[]) => !sinBordes || distancia(mapa, contorno, p) >= borde
  let resto: [string, Forma] | null = null
  for (const [clave, forma] of formas) {
    if (!contiene(forma.manzana.contorno, [lng, lat])) continue
    if (!forma.resto) return lejosDe(forma.manzana.contorno) ? clave : null
    resto = [clave, forma]
  }
  if (!resto || !lejosDe(resto[1].manzana.contorno)) return null
  return [...formas.values()].every((f) => f.resto || lejosDe(f.manzana.contorno)) ? resto[0] : null
}

/** El lado que se tocó, si el toque fue cerca de uno. */
function ladoTocado(mapa: L.Map, manzana: Manzana, lados: Map<string, L.Polyline>, p: L.Point): string | undefined {
  let mejor: { cuadra: string; pixeles: number } | undefined
  for (const c of manzana.cuadras) {
    const linea = (lados.get(claveCuadra(manzana, c))!.getLatLngs() as L.LatLng[]).map((l): Punto => [l.lng, l.lat])
    const lejos = distancia(mapa, linea, p)
    if (lejos <= CERCA_DEL_LADO && (!mejor || lejos < mejor.pixeles)) mejor = { cuadra: c.clave, pixeles: lejos }
  }
  return mejor?.cuadra
}

/** Píxeles de un punto a una línea. */
function distancia(mapa: L.Map, linea: Punto[], p: L.Point): number {
  const puntos = linea.map((x) => mapa.latLngToContainerPoint(aLatLng(x)))
  return Math.min(...puntos.slice(1).map((b, i) => L.LineUtil.pointToSegmentDistance(p, puntos[i], b)))
}

/** El contorno sin la calle: las manzanas llegan hasta el medio de cada una. */
function achicar(contorno: Punto[]): Punto[] {
  // El contorno termina donde empieza: para que esa esquina se corra bien, tiene que conocer a sus dos vecinas.
  return correr([contorno[contorno.length - 2], ...contorno, contorno[1]], VEREDA, sentidoDe(contorno)).slice(1, -1)
}

function icono(texto: string, color: string): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [26, 26],
    html: `<span style="display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:${color};color:#fff;border:2px solid #fff;font:700 14px sans-serif;box-shadow:0 1px 3px #0006">${texto}</span>`,
  })
}

function numero(n: number, dePaso: boolean): L.DivIcon {
  const [fondo, letra] = dePaso ? ['#fff', COLOR_YO] : [COLOR_YO, '#fff']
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
