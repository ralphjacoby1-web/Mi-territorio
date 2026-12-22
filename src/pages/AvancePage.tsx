import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { claveCuadra, cuantasManzanas, type Marca } from '../avance/avance'
import { Cierre } from '../avance/Cierre'
import { MapaAvance } from '../avance/MapaAvance'
import { PanelNoVisitar, type EdicionNoVisitar } from '../avance/PanelNoVisitar'
import { Resumen } from '../avance/Resumen'
import { useAvance, type TerritorioEnSalida } from '../avance/useAvance'
import { calleCorta, prepararZona } from '../calles/calles'
import type { Manzana } from '../calles/manzanas'
import { useCompu } from '../compu'
import { sePuedeCerrar } from '../historial/historial'
import { PanelRecorrido, type RecorridoElegido } from '../recorrido/PanelRecorrido'
import { boton, botonPrincipal, tarjeta } from '../salidas/estilos'
import { fechaCorta, horaSinCero, hoyLocal } from '../salidas/salidas'
import { useUbicacion } from '../salidas/ubicacion'

/** Lejos de esto (en metros) de los territorios de la salida, un punto está mal marcado. */
const LEJOS = 60

const flotante = 'vidrio pointer-events-auto outline-none focus-visible:ring-2 focus-visible:ring-(--yo)'

/** En el celular, además de marcar, se abre de a uno. En la compu están todos a la vista. */
type Panel = 'lista' | 'recorrido' | 'no-visitar'

/** Durante la salida, el mapa entero: pintar las manzanas hechas, ver qué falta y las direcciones a no visitar. */
export function AvancePage() {
  const { fecha = '', id = '' } = useParams()
  return <Avance key={id} salidaId={Number(id)} fecha={fecha} />
}

function Avance({ salidaId, fecha }: { salidaId: number; fecha: string }) {
  const auth = useAuth()
  const perfil = auth.estado === 'con-sesion' ? auth.perfil : null
  const { estado, salida, noVisitar, red, territorios, marcar, recargar, sinMandar, sinInternet, error } = useAvance(salidaId, fecha)
  const compu = useCompu()
  const ubicacion = useUbicacion()
  const [buscar] = useSearchParams()
  const [panel, setPanel] = useState<Panel | null>(null)
  /** Cada vez que se pintó o se tocó, para poder deshacer de a una. */
  const [pasos, setPasos] = useState<Marca[][]>([])
  const [cerca, setCerca] = useState(false)
  const [recorrido, setRecorrido] = useState<RecorridoElegido | null>(null)
  const [edicion, setEdicion] = useState<EdicionNoVisitar | null>(null)
  const pantalla = useRef<HTMLDivElement>(null)
  const barra = useRef<HTMLElement>(null)
  const abajo = useRef<HTMLDivElement>(null)

  useEffect(() => {
    pantalla.current?.focus({ preventScroll: true })
  }, [])

  const listo = estado === 'listo' && salida != null
  const enCierre = buscar.has('cierre')
  // Los créditos del mapa van arriba de lo que tape el panel del celular.
  useEffect(() => {
    const el = abajo.current
    if (!el || compu || typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(() => pantalla.current?.style.setProperty('--tapado-abajo', `${el.offsetHeight + 12}px`))
    observador.observe(el)
    return () => observador.disconnect()
  }, [listo, compu, enCierre])

  function tapado() {
    const lado = abajo.current?.getBoundingClientRect()
    const arriba = barra.current?.getBoundingClientRect().bottom ?? 0
    if (!lado) return { arriba, derecha: 0, abajo: 0, izquierda: 0 }
    if (!compu) return { arriba, derecha: 0, abajo: window.innerHeight - lado.top, izquierda: 0 }
    return { arriba, derecha: window.innerWidth - lado.left, abajo: 0, izquierda: barra.current?.getBoundingClientRect().left ?? 0 }
  }

  const volverA = perfil?.rol === 'encargado' ? '/salidas' : '/mis-salidas'
  const marco = (contenido: ReactNode) => (
    <div ref={pantalla} role="dialog" aria-label="Marcar manzanas" tabIndex={-1} className="marcar fixed inset-0 z-[790] bg-fondo outline-none">
      {contenido}
    </div>
  )
  const volver = (
    <Link to={volverA} aria-label="Volver a las salidas" title="Volver" className={`${flotante} flex size-14 shrink-0 items-center justify-center rounded-full`}>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </Link>
  )
  const claseBarra = 'pointer-events-none absolute top-3 right-3 left-3 flex flex-col items-start gap-2 compu:top-4 compu:right-[440px] compu:left-[calc(var(--menu-costado)+20px)]'

  if (!listo)
    return marco(
      <header className={claseBarra}>
        {volver}
        <p role={estado === 'cargando' ? 'status' : 'alert'} className="vidrio pointer-events-auto max-w-xl rounded-[1.875rem] px-6 py-4 text-xl">
          {estado === 'cargando'
            ? 'Cargando las manzanas…'
            : estado === 'no-existe'
              ? 'Esa salida ya no existe.'
              : 'No se pudo cargar la salida. Abrila una vez con internet y después la vas a poder usar sin conexión.'}
        </p>
      </header>,
    )

  const esSuya = perfil?.rol === 'encargado' || salida.conductor_id === perfil?.id
  const puedeMarcar = esSuya && !salida.cerrada && salida.fecha <= hoyLocal()
  const cerrando = enCierre && esSuya && (salida.cerrada || sePuedeCerrar(salida))

  /** Las cuadras que cambian en una manzana: las que faltan al marcar, las hechas al borrar. */
  function marcaDe(territorioId: number, manzana: Manzana, hechas: boolean, cuadra?: string): Marca {
    const yaHechas = territorios.find((t) => t.territorio.id === territorioId)?.hechas
    const cuadras = manzana.cuadras.filter((c) => (!cuadra || c.clave === cuadra) && yaHechas?.has(claveCuadra(manzana, c)) !== hechas)
    return { territorioId, manzana, cuadras: cuadras.map((c) => c.clave), hechas }
  }

  function anotar(marcas: Marca[]) {
    const nuevas = marcas.filter((m) => m.cuadras.length > 0)
    if (nuevas.length === 0) return
    marcar(nuevas)
    setPasos((p) => [...p, nuevas])
  }

  /** Si ya estaba todo hecho, se desmarca; si no, se completa lo que falta. */
  function tocar(territorioId: number, manzana: Manzana, cuadra?: string) {
    if (!puedeMarcar) return
    const falta = marcaDe(territorioId, manzana, true, cuadra)
    anotar([falta.cuadras.length > 0 ? falta : marcaDe(territorioId, manzana, false, cuadra)])
  }

  function deshacer() {
    marcar(pasos[pasos.length - 1].map((m) => ({ ...m, hechas: !m.hechas })))
    setPasos(pasos.slice(0, -1))
  }

  const dePunto = edicion?.punto ? territorioDe(edicion.punto, territorios) : null
  function marcarPunto(lat: number, lng: number) {
    setEdicion((e) => {
      if (!e) return e
      // La calle más cercana ya queda escrita; falta el número.
      const calle = calleCercana({ lat, lng }, territorios)
      return { ...e, punto: { lat, lng }, direccion: e.direccion || (calle ? `${calleCorta(calle)} ` : '') }
    })
  }

  const { hechas, total } = cuantasManzanas(territorios)
  const faltan = total - hechas
  const anteriores = territorios.filter((t) => t.faltaron)
  const empezo = pasos.length > 0 || territorios.some((t) => t.hechas.size > 0)

  function ayuda(): string {
    if (sinInternet) return sinMandar > 0 ? 'Sin conexión. Lo que marcás queda guardado en este celular y se manda solo.' : 'Sin conexión. Podés seguir marcando igual.'
    if (salida!.cerrada) return 'La salida está cerrada.'
    if (salida!.fecha > hoyLocal()) return 'Vas a poder marcar desde el día de la salida.'
    if (!puedeMarcar || total === 0) return ''
    if (faltan === 0) return 'Si alguna no la hicieron, tocala y se borra.'
    if (cerca) return 'Tocá un lado para marcar solo esa cuadra.'
    if (anteriores.length > 0 && !empezo) return 'En naranja, lo que faltó la vez anterior.'
    return compu ? 'Pasá el mouse apretado por las que hicieron.' : 'Pasá el dedo por las que hicieron.'
  }

  function titulo(): string {
    if (total === 0) return 'Sin territorios en el mapa'
    if (faltan === 0) return 'Están todas hechas'
    if (!puedeMarcar) return `Hicieron ${hechas} de ${total} manzanas`
    return faltan === 1 ? 'Falta 1 manzana' : `Faltan ${faltan} manzanas`
  }

  const marcando = (
    <>
      <section aria-label="Cómo va" className="flex items-center gap-4 rounded-[2rem] bg-tarjeta px-4 py-3.5">
        <Anillo parte={total ? hechas / total : 0} />
        <div className="min-w-0">
          <h2 className="text-2xl leading-[1.08] font-medium tracking-[-0.03em] compu:text-[1.75rem]">{titulo()}</h2>
          <p role="status" className="mt-1.5 text-[1.0625rem] leading-snug text-suave">
            {ayuda()}
          </p>
        </div>
      </section>
      {error && (
        <p role="alert" className="mt-2 px-3 text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {(puedeMarcar || salida.cerrada) && (
        <div className="mt-2.5 flex gap-2">
          {puedeMarcar && (
            <button type="button" aria-label="Deshacer" title="Deshacer" disabled={pasos.length === 0} onClick={deshacer} className="flex size-16 shrink-0 items-center justify-center rounded-full bg-tarjeta hover:bg-relieve disabled:text-suave/50">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3" />
              </svg>
            </button>
          )}
          {esSuya && (salida.cerrada || sePuedeCerrar(salida)) && (
            <Link to="?cierre" className="pildora flex h-16 flex-1 items-center justify-center rounded-full text-[1.1875rem] font-medium hover:opacity-90">
              {salida.cerrada ? 'Ver el cierre' : 'Terminar'}
            </Link>
          )}
        </div>
      )}
    </>
  )

  const paneles: Record<Panel, ReactNode> = {
    recorrido: salida.cerrada ? null : (
      <PanelRecorrido
        territorios={territorios}
        red={red}
        lugar={salida.lugar}
        yo={ubicacion.posicion}
        elegido={recorrido}
        onElegir={setRecorrido}
      />
    ),
    'no-visitar': (
      <PanelNoVisitar
        lista={noVisitar}
        territorios={territorios}
        puedeEditar={esSuya}
        edicion={edicion}
        onEditar={setEdicion}
        territorioDelPunto={dePunto}
        onCambio={recargar}
      />
    ),
    lista: (
      <section aria-label="Lista" className={tarjeta}>
        <h2 className="mb-2 font-titulo text-2xl leading-tight font-medium tracking-tight">Territorio por territorio</h2>
        {anteriores.map(({ territorio, faltaron }) => (
          <p key={territorio.id} className="mb-3 text-lg">
            El {territorio.numero} quedó a medias el {faltaron!.fecha.split('-').reverse().slice(0, 2).join('/')}. Conviene empezar por{' '}
            {faltaron!.cuadras.size === 1 ? 'la cuadra que faltó' : `las ${faltaron!.cuadras.size} cuadras que faltaron`}, en naranja.
          </p>
        ))}
        <Resumen territorios={territorios} />
        {territorios.map((t) => (
          <ListaCuadras key={t.territorio.id} datos={t} puedeMarcar={puedeMarcar} onTocar={(m, c) => tocar(t.territorio.id, m, c)} />
        ))}
      </section>
    ),
  }

  return marco(
    <>
      <MapaAvance
        territorios={territorios}
        lugar={salida.lugar}
        noVisitar={noVisitar}
        onPintar={
          puedeMarcar && !cerrando
            ? (manzanas, si) => anotar(manzanas.map(({ territorioId, manzana }) => marcaDe(territorioId, manzana, si)))
            : undefined
        }
        onTocar={tocar}
        onCerca={setCerca}
        onTocarNoVisitar={() => setPanel('no-visitar')}
        marcandoPunto={edicion != null}
        onMarcarPunto={marcarPunto}
        punto={edicion?.punto ?? null}
        yo={ubicacion.posicion}
        recorrido={recorrido?.recorrido.pasos ?? null}
        tapado={tapado}
      />

      <header ref={barra} className={claseBarra}>
        <div className="flex max-w-full gap-2">
          {volver}
          <h1 className="vidrio flex h-14 min-w-0 items-center rounded-full px-5 text-lg font-medium">
            <span className="truncate">
              {fechaCorta(salida.fecha)}, {horaSinCero(salida.hora)}
              {salida.conductor_id !== perfil?.id && ` · ${salida.conductor}`}
            </span>
          </h1>
        </div>
        {puedeMarcar && !empezo && !cerca && total > 0 && (
          <p className="vidrio mr-14 rounded-3xl px-4 py-2 text-base">
            {compu ? 'Para mover el mapa, arrastralo desde afuera de las manzanas.' : 'Con un dedo pintás, con dos movés el mapa.'}
          </p>
        )}
        {ubicacion.error && (
          <p role="alert" className="vidrio mr-14 rounded-3xl px-4 py-2 text-base">
            {ubicacion.error}
          </p>
        )}
      </header>

      <button
        type="button"
        aria-label={ubicacion.estado === 'apagada' ? 'Ver dónde estoy' : 'Dejar de mostrarme'}
        title={ubicacion.estado === 'apagada' ? 'Ver dónde estoy' : 'Dejar de mostrarme'}
        aria-pressed={ubicacion.estado !== 'apagada'}
        onClick={ubicacion.estado === 'apagada' ? ubicacion.activar : ubicacion.apagar}
        className={`${flotante} absolute top-[186px] right-2.5 flex size-[46px] items-center justify-center rounded-full compu:top-[118px] compu:right-[434px] ${ubicacion.estado === 'apagada' ? '' : 'text-(--yo)'} ${ubicacion.estado === 'buscando' ? 'animate-pulse' : ''}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="6.5" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
      </button>

      {cerrando ? (
        <Cierre salida={salida} territorios={territorios} noVisitar={noVisitar} sinMandar={sinMandar} sinInternet={sinInternet} volverA={volverA} onCambio={recargar} />
      ) : compu ? (
        <div ref={abajo} className="vidrio sobre-vidrio absolute top-4 right-4 flex max-h-[calc(100dvh-32px)] w-[400px] flex-col overflow-hidden rounded-[2.75rem] p-3">
          {marcando}
          <div className="-mx-3 mt-3 flex min-h-0 flex-col gap-3 overflow-y-auto overscroll-contain px-3">
            {paneles.recorrido}
            {paneles['no-visitar']}
            {paneles.lista}
          </div>
        </div>
      ) : (
        <div ref={abajo} className="absolute inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] flex flex-col gap-2">
          {panel === null && (
            <div className="flex gap-2">
              <Abrir onClick={() => setPanel('lista')}>Lista</Abrir>
              {!salida.cerrada && <Abrir onClick={() => setPanel('recorrido')}>Recorrido</Abrir>}
              <Abrir onClick={() => setPanel('no-visitar')}>{noVisitar.length > 0 ? `No visitar: ${noVisitar.length}` : 'No visitar'}</Abrir>
            </div>
          )}
          <div className="vidrio sobre-vidrio overflow-hidden rounded-[2.75rem] p-3">
            {panel === null ? (
              marcando
            ) : (
              <>
                <div className="max-h-[46dvh] overflow-y-auto overscroll-contain rounded-[1.875rem]">{paneles[panel]}</div>
                {!edicion && (
                  <button type="button" onClick={() => setPanel(null)} className={`${puedeMarcar ? botonPrincipal : boton} mt-2.5 h-14 w-full text-lg`}>
                    {puedeMarcar ? 'Seguir marcando' : 'Volver al mapa'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>,
  )
}

function Abrir({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`${flotante} h-12 rounded-full px-4 text-base font-medium whitespace-nowrap`}>
      {children}
    </button>
  )
}

/** Cuánto se hizo, de un vistazo. */
function Anillo({ parte }: { parte: number }) {
  return (
    <svg viewBox="0 0 76 76" aria-hidden="true" className="size-16 shrink-0 -rotate-90" fill="none" strokeWidth="11">
      <circle cx="38" cy="38" r="31" stroke="var(--relieve)" />
      <circle
        cx="38"
        cy="38"
        r="31"
        stroke="var(--texto)"
        pathLength="100"
        strokeDasharray={`${parte * 100} 100`}
        className="transition-[stroke-dasharray] duration-300 motion-reduce:transition-none"
      />
    </svg>
  )
}

/** Lo mismo que el mapa pero en una lista, por calle. */
function ListaCuadras({ datos, puedeMarcar, onTocar }: { datos: TerritorioEnSalida; puedeMarcar: boolean; onTocar: (m: Manzana, cuadra?: string) => void }) {
  return (
    <details className="mt-3 rounded-2xl border border-control px-4 py-3">
      <summary className="cursor-pointer text-lg font-semibold">Lista del {datos.territorio.numero}</summary>
      <ol className="mt-2 flex flex-col gap-3">
        {datos.manzanas.map((m, i) => (
          <li key={m.clave}>
            <p className="text-base font-semibold">{m.clave === 'resto' ? 'Otras cuadras' : `Manzana ${i + 1}`}</p>
            {m.cuadras.map((c) => (
              <label key={c.clave} className="flex min-h-11 items-center gap-3 text-lg">
                <input type="checkbox" className="size-6" disabled={!puedeMarcar} checked={datos.hechas.has(claveCuadra(m, c))} onChange={() => onTocar(m, c.clave)} />
                {c.clave === 'zona' ? 'Toda la zona' : c.calle ? calleCorta(c.calle) : 'Calle sin nombre'}
                {datos.faltaron?.cuadras.has(claveCuadra(m, c)) && <span className="text-base text-suave">faltó la vez anterior</span>}
              </label>
            ))}
          </li>
        ))}
      </ol>
    </details>
  )
}

/** El territorio donde cae el punto, o el más cercano si está en la vereda de enfrente. */
function territorioDe({ lat, lng }: { lat: number; lng: number }, territorios: TerritorioEnSalida[]): number | null {
  const cercanos = territorios
    .map(({ territorio }) => {
      const zona = prepararZona(territorio.limite)
      const p = zona.aMetros([lng, lat])
      return { id: territorio.id, metros: zona.contiene(p) ? 0 : zona.distanciaAlLimite(p) }
    })
    .sort((a, b) => a.metros - b.metros)
  return cercanos[0] && cercanos[0].metros <= LEJOS ? cercanos[0].id : null
}

function calleCercana({ lat, lng }: { lat: number; lng: number }, territorios: TerritorioEnSalida[]): string | null {
  let mejor: { calle: string; metros: number } | null = null
  for (const c of territorios.flatMap((t) => t.manzanas.flatMap((m) => m.cuadras))) {
    if (!c.calle) continue
    const zona = prepararZona({ type: 'Polygon', coordinates: [c.linea] })
    const metros = zona.distanciaAlLimite(zona.aMetros([lng, lat]))
    if (!mejor || metros < mejor.metros) mejor = { calle: c.calle, metros }
  }
  return mejor && mejor.metros <= LEJOS ? mejor.calle : null
}
