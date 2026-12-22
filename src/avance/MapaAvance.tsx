import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { Punto } from '../calles/calles'
import { contiene, correr, metrosEntre, recortar, sentidoDe, type Manzana } from '../calles/manzanas'
import { dibujar, type Pixel } from '../recorrido/dibujo'
import type { Trecho } from '../recorrido/recorrido'
import type { Lugar } from '../salidas/salidas'
import type { Posicion } from '../salidas/ubicacion'
import { claveCuadra, type NoVisitar } from './avance'
import { COLOR_ANTERIOR, COLOR_FALTA, COLOR_HECHA, COLOR_NO_VISITAR, colorRecorrido } from './colores'
import { pintarConElDedo } from './dedo'
import type { TerritorioEnSalida } from './useAvance'
import { acomodarNumeros, crearMapa, dibujarYo, iconoLugar, ponerCartel } from '../mapa/crear'
import type { Territorio } from '../mapa/territorios'
import { LIBRE } from '../mapa/vistas'

/** Más lejos que esto las cuadras quedan muy juntas para el dedo: se marca la manzana entera. */
const ZOOM_CUADRAS = 17
/** Lo cerca que hay que tocar de un lado, en píxeles, para marcar esa cuadra sola. */
const CERCA_DEL_LADO = 16
/** Metros que se deja libre la calle alrededor de cada manzana. */
const VEREDA = 5

const NADIE: Territorio[] = []
const NINGUNO: number[] = []

type Props = {
  territorios: TerritorioEnSalida[]
  /** Los territorios de otras salidas: solo se ven, para ubicarse. */
  vecinos?: Territorio[]
  /** Territorios que se ven hechos enteros, aunque no se hayan marcado sus manzanas. */
  enteros?: number[]
  /** Al cambiar, el mapa se vuelve a acomodar: lo que tapa la hoja es otra cosa. */
  hoja?: string
  lugar: Lugar | null
  noVisitar: NoVisitar[]
  /** Pasar el dedo pinta manzanas enteras (o las borra). Sin esto, el mapa es para mirar. */
  onPintar?: (manzanas: { territorioId: number; manzana: Manzana }[], hechas: boolean) => void
  /** El dedo solo borra. */
  borrando?: boolean
  /** Tocar una manzana la marca entera; con el mapa cerca, tocar un lado marca solo esa cuadra. */
  onTocar?: (territorioId: number, manzana: Manzana, cuadra?: string) => void
  /** Si el mapa está tan cerca que se pueden tocar las cuadras. */
  onCerca?: (cerca: boolean) => void
  onTocarNoVisitar?: (n: NoVisitar) => void
  /** Tocar el mapa marca un punto en lugar de una manzana. */
  marcandoPunto?: boolean
  onMarcarPunto?: (lat: number, lng: number) => void
  punto?: { lat: number; lng: number } | null
  /** El recorrido sugerido: una vuelta, con flechas que dicen para dónde se camina. */
  recorrido?: Trecho[] | null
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
  const { territorios, vecinos = NADIE, enteros = NINGUNO, hoja = '', lugar, noVisitar, marcandoPunto = false, punto = null, yo = null, recorrido = null } = props
  const contenedor = useRef<HTMLDivElement>(null)
  const estela = useRef<SVGPolylineElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capaPuntos = useRef<L.LayerGroup | null>(null)
  const capaRecorrido = useRef<L.LayerGroup | null>(null)
  const capaYo = useRef<L.LayerGroup | null>(null)
  const formas = useRef(new Map<string, Forma>())
  /** El contorno de cada territorio, por número. */
  const zonas = useRef(new Map<number, L.Polygon>())
  const llamadas = useRef(props)
  useEffect(() => {
    llamadas.current = props
  })

  useEffect(() => {
    if (!contenedor.current || !estela.current) return
    const { mapa: m, desarmar } = crearMapa(contenedor.current, 'bottomright')
    // Tocar dos manzanas seguidas no es acercar.
    m.doubleClickZoom.disable()
    // Las flechas del recorrido van arriba de los nombres de las calles (450), que si no las tapan.
    const flechas = m.createPane('flechas')
    flechas.style.zIndex = '460'
    flechas.style.pointerEvents = 'none'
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
      borrando: () => !!llamadas.current.borrando,
      onTrazo: (trazo) => {
        pintarFormas(formas.current, llamadas.current.territorios, llamadas.current.enteros)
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
    zonas.current.clear()
    for (const { territorio, manzanas } of llamadas.current.territorios) {
      const limite = territorio.limite.coordinates[0] as Punto[]
      const zona = L.polygon(limite.map(aLatLng), { color: 'var(--elegido-borde)', weight: 2.6, fillColor: 'var(--elegido)', fillOpacity: 1, interactive: false })
      ponerCartel(zona, territorio.numero, undefined, 'numero-marca')
      zona.addTo(grupo)
      zonas.current.set(territorio.numero, zona)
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
    }
    grupo.addTo(m)
    return () => {
      grupo.remove()
    }
  }, [claveFormas])

  // El encuadre: al empezar, y cuando cambia lo que tapa la hoja.
  useEffect(() => {
    const limites = L.latLngBounds([])
    for (const { territorio } of llamadas.current.territorios) limites.extend((territorio.limite.coordinates[0] as Punto[]).map(aLatLng))
    if (limites.isValid()) encuadrar(limites)
  }, [claveFormas, hoja])

  useEffect(() => {
    const m = mapa.current
    if (!m || vecinos.length === 0) return
    const capas = new Map(zonas.current)
    const marcas = new Set(zonas.current.keys())
    const grupo = L.featureGroup()
    for (const t of vecinos) {
      const zona = L.polygon((t.limite.coordinates[0] as Punto[]).map(aLatLng), {
        color: LIBRE.borde,
        weight: LIBRE.grosor,
        fill: false,
        interactive: false,
      })
      ponerCartel(zona, t.numero)
      zona.addTo(grupo)
      capas.set(t.numero, zona)
    }
    grupo.addTo(m).bringToBack()
    const acomodar = () => acomodarNumeros(m, capas, { marcas })
    acomodar()
    m.on('zoomend', acomodar)
    return () => {
      m.off('zoomend', acomodar)
      grupo.remove()
    }
  }, [vecinos, claveFormas])

  useEffect(() => pintarFormas(formas.current, territorios, enteros), [territorios, enteros, claveFormas])

  useEffect(() => {
    const capa = capaPuntos.current
    if (!capa) return
    capa.clearLayers()
    if (lugar?.lat != null && lugar.lng != null) {
      L.marker([lugar.lat, lugar.lng], { pane: 'puntos', icon: iconoLugar(), interactive: false })
        .bindTooltip(lugar.nombre, { permanent: true, direction: 'top', offset: [0, -18], className: 'numero-territorio nombre-lugar' })
        .addTo(capa)
    }
    for (const n of noVisitar) {
      if (n.lat == null || n.lng == null) continue
      L.marker([n.lat, n.lng], { icon: icono('✕', COLOR_NO_VISITAR), title: `No visitar: ${n.direccion}`, bubblingMouseEvents: false })
        .on('click', () => llamadas.current.onTocarNoVisitar?.(n))
        .addTo(capa)
    }
    if (punto) L.marker([punto.lat, punto.lng], { pane: 'puntos', icon: iconoLugar(), interactive: false, zIndexOffset: 500 }).addTo(capa)
  }, [lugar, noVisitar, punto])

  useEffect(() => {
    const capa = capaRecorrido.current
    if (!capa) return
    capa.clearLayers()
    const m = mapa.current
    if (!m || !recorrido?.length) return
    // Las esquinas, las flechas y las dos manos de una calle se miden en píxeles: se rehacen con cada escala.
    const trazo = L.layerGroup().addTo(capa)
    const rehacer = () => {
      const zoom = m.getZoom()
      // De lejos las cuadras quedan chicas: el trazo también, para que no se empaste.
      const tamano = Math.min(1, Math.max(0.6, 1 - (ZOOM_CUADRAS - zoom) * 0.25))
      const { lineas, flechas } = dibujar(recorrido, (p) => m.project(aLatLng(p), zoom), tamano)
      const enMapa = (ps: Pixel[]) => ps.map(({ x, y }) => m.unproject([x, y], zoom))
      const fija = { interactive: false, smoothFactor: 0 }
      trazo.clearLayers()
      for (const l of lineas) L.polyline(enMapa(l.puntos), { ...fija, color: '#ffffff', weight: 8.5 * tamano, opacity: 0.95 }).addTo(trazo)
      for (const { dePaso, pedazos } of lineas)
        for (const { puntos, avance, desde } of pedazos)
          L.polyline(enMapa(puntos), {
            ...fija,
            color: colorRecorrido(avance),
            weight: 5 * tamano,
            dashArray: dePaso ? `${2 * tamano} ${8 * tamano}` : undefined,
            dashOffset: dePaso ? String(desde) : undefined,
          }).addTo(trazo)
      for (const f of flechas) L.polygon(enMapa(f.contorno), { ...fija, pane: 'flechas', color: '#ffffff', weight: 1.5, fillColor: colorRecorrido(f.avance), fillOpacity: 1 }).addTo(trazo)
    }
    encuadrar(L.latLngBounds(recorrido.flatMap((t) => t.linea.map(aLatLng))))
    rehacer()
    m.on('zoomend', rehacer)

    const inicio = recorrido[0].linea[0]
    // En el lugar de encuentro ya hay una marca.
    if (lugar?.lat == null || lugar.lng == null || metrosEntre(inicio, [lugar.lng, lugar.lat]) > 15)
      L.marker(aLatLng(inicio), { pane: 'puntos', icon: iconoSalida(), interactive: false })
        .bindTooltip('Salida y llegada', { permanent: true, direction: 'top', offset: [0, -11], className: 'numero-territorio nombre-lugar' })
        .addTo(capa)
    return () => {
      m.off('zoomend', rehacer)
    }
  }, [recorrido, lugar])

  useEffect(() => {
    const capa = capaYo.current
    if (!capa) return
    capa.clearLayers()
    if (!yo) return
    dibujarYo(capa, yo)
  }, [yo])

  useEffect(() => {
    const zona = mapa.current?.getContainer()
    if (zona) zona.style.cursor = marcandoPunto ? 'crosshair' : ''
  }, [marcandoPunto])

  return (
    <div className="absolute inset-0 z-0 select-none">
      <div ref={contenedor} className="h-full w-full" aria-label="Mapa de las manzanas" />
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-[600] h-full w-full">
        <polyline ref={estela} fill="none" stroke="var(--estela)" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

/** Pinta cada manzana según lo que se hizo. */
function pintarFormas(formas: Map<string, Forma>, territorios: TerritorioEnSalida[], enteros: number[] = NINGUNO) {
  const porId = new Map(territorios.map((t) => [t.territorio.id, t]))
  for (const forma of formas.values()) {
    if (enteros.includes(forma.territorioId)) {
      pintarForma(forma, true)
      continue
    }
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
    fillOpacity: entera ? (resto ? 0.7 : 0.94) : anterior ? 0.22 : resto ? 0 : 1,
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

/** Donde se arranca y se termina: mitad de cada color. */
function iconoSalida(): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [22, 22],
    html: `<span style="display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:linear-gradient(to right,${colorRecorrido(0)} 50%,${colorRecorrido(1)} 50%);box-shadow:0 1px 4px #0005"><span style="width:10px;height:10px;border-radius:50%;background:#fff"></span></span>`,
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
