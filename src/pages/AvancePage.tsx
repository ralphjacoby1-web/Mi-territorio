import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { claveCuadra, cuantasManzanas, type Marca } from '../avance/avance'
import { Cierre } from '../avance/Cierre'
import { HOJA } from '../avance/hoja'
import { MapaAvance } from '../avance/MapaAvance'
import { PanelNoVisitar, type EdicionNoVisitar } from '../avance/PanelNoVisitar'
import { Resumen } from '../avance/Resumen'
import { useAvance, type TerritorioEnSalida } from '../avance/useAvance'
import { calleCorta, prepararZona } from '../calles/calles'
import type { Manzana } from '../calles/manzanas'
import { useCompu } from '../compu'
import { Control } from '../mapa/Control'
import { useMiUbicacion } from '../mapa/contexto'
import { Icono } from '../Iconos'
import { Desplegable, Mensaje } from '../Piezas'
import { sePuedeCerrar } from '../historial/historial'
import { ReferenciaRecorrido } from '../recorrido/ReferenciaRecorrido'
import { PanelRecorrido, type RecorridoElegido } from '../recorrido/PanelRecorrido'
import { boton, botonGrande, clasePestana, grupoPestanas, tarjeta } from '../salidas/estilos'
import { diaCorto, horaSinCero, hoyLocal } from '../salidas/salidas'

/** Lejos de esto (en metros) de los territorios de la salida, un punto está mal marcado. */
const LEJOS = 60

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
  const { estado, salida, noVisitar, red, territorios, vecinos, marcar, recargar, sinMandar, sinInternet, error } = useAvance(salidaId, fecha)
  const compu = useCompu()
  const ubicacion = useMiUbicacion(true)
  const [buscar] = useSearchParams()
  const [panel, setPanel] = useState<Panel | null>(null)
  /** Cada vez que se pintó o se tocó, para poder deshacer de a una. */
  const [pasos, setPasos] = useState<Marca[][]>([])
  /** Qué hace el dedo al pasar. */
  const [modo, setModo] = useState<'hecha' | 'borrar'>('hecha')
  const [cerca, setCerca] = useState(false)
  /** En el cierre, los que se dan por hechos sin haber marcado sus manzanas. */
  const [enteros, setEnteros] = useState<number[]>([])
  const [recorrido, setRecorrido] = useState<RecorridoElegido | null>(null)
  const [edicion, setEdicion] = useState<EdicionNoVisitar | null>(null)
  const pantalla = useRef<HTMLDivElement>(null)
  const abajo = useRef<HTMLElement>(null)
  const ponerHoja = useCallback((el: HTMLElement | null) => {
    abajo.current = el
  }, [])
  const zonaNoVisitar = useRef<HTMLDivElement>(null)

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
    const hoja = abajo.current
    if (!hoja) return { arriba: 60, derecha: 0, abajo: 0, izquierda: 0 }
    // Sin getBoundingClientRect: mientras la hoja entra, todavía no está en su lugar.
    return compu ? { arriba: recorrido ? 72 : 16, derecha: 70, abajo: 16, izquierda: hoja.offsetLeft + hoja.offsetWidth } : { arriba: cerrando ? 14 : recorrido ? 72 : 60, derecha: cerrando ? 0 : 58, abajo: hoja.offsetHeight + 8, izquierda: 0 }
  }

  const volverA = perfil?.rol === 'encargado' ? '/salidas' : '/mis-salidas'
  const marco = (contenido: ReactNode) => (
    <div ref={pantalla} role="dialog" aria-label="Marcar manzanas" tabIndex={-1} className="marcar fixed inset-0 z-[790] bg-fondo outline-none">
      {contenido}
    </div>
  )
  const cerrar = (clase: string) => (
    <Link to={volverA} aria-label="Volver a las salidas" title="Volver" className={clase}>
      <Icono de="cruz" className="size-[21px]" grosor={2.6} />
    </Link>
  )

  if (!listo)
    return marco(
      <div className={HOJA}>
        <div className="flex items-center gap-3 p-5 compu:p-6">
          <p role={estado === 'cargando' ? 'status' : 'alert'} className="min-w-0 flex-1 text-lg">
            {estado === 'cargando'
              ? 'Cargando las manzanas…'
              : estado === 'no-existe'
                ? 'Esa salida ya no existe.'
                : 'No se pudo cargar la salida. Abrila una vez con internet y después la vas a poder usar sin conexión.'}
          </p>
          {cerrar('redondo-gris')}
        </div>
      </div>,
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
    if (modo === 'borrar') return anotar([marcaDe(territorioId, manzana, false, cuadra)])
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
    if (modo === 'borrar') return compu ? 'Pasá el mouse apretado por las que quieras borrar.' : 'Pasá el dedo por las que quieras borrar.'
    if (faltan === 0) return 'Están todas hechas.'
    if (cerca) return 'Tocá un lado para marcar solo esa cuadra.'
    if (anteriores.length > 0 && !empezo) return 'En naranja, lo que faltó la vez anterior.'
    if (empezo) return compu ? 'Pasá el mouse apretado por las que ya hiciste.' : 'Pasá el dedo por las que ya hiciste.'
    return compu
      ? 'Pasá el mouse apretado por las que ya hiciste. El mapa se mueve arrastrando desde afuera de las manzanas.'
      : 'Pasá el dedo por las que ya hiciste. Con dos dedos movés el mapa.'
  }

  const cuando = `${diaCorto(salida.fecha)} a las ${horaSinCero(salida.hora)}`
  const deQuien = salida.conductor_id !== perfil?.id && salida.conductor ? `${salida.conductor}, ${cuando.toLowerCase()}` : salida.fecha === hoyLocal() ? '' : cuando
  const seCierra = esSuya && (salida.cerrada || sePuedeCerrar(salida))
  const textoNoVisitar = noVisitar.length > 0 ? `No visitar: ${noVisitar.length}` : 'No visitar'
  function verNoVisitar() {
    if (compu) zonaNoVisitar.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    else setPanel('no-visitar')
  }

  const marcando = (
    <section aria-label="Cómo va">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 px-1">
          <h2 className="titulo-pantalla">{total === 0 ? 'Sin manzanas en el mapa' : `${hechas} de ${total} ${total === 1 ? 'manzana' : 'manzanas'}`}</h2>
          {deQuien && <p className="mt-0.5 text-base font-semibold">{deQuien}</p>}
          <p role="status" className="mt-0.5 text-base leading-snug text-suave empty:hidden">
            {ayuda()}
          </p>
        </div>
        {compu && cerrar('redondo-gris')}
      </div>
      <div aria-hidden="true" className="mx-1 mt-3 h-1.5 overflow-hidden rounded-full bg-(--relieve-fuerte)">
        <div className="h-full rounded-full bg-(--hecha) transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${total ? (100 * hechas) / total : 0}%` }} />
      </div>
      {error && (
        <Mensaje ok={false} className="mt-2">
          {error}
        </Mensaje>
      )}
      {ubicacion.error && (
        <Mensaje ok={false} className="mt-2">
          {ubicacion.error}
        </Mensaje>
      )}
      {puedeMarcar ? (
        <div role="group" aria-label="Qué hace el dedo" className={`mt-3 ${grupoPestanas}`}>
          <button type="button" aria-label="Marcar como hechas" aria-pressed={modo === 'hecha'} onClick={() => setModo('hecha')} className={clasePestana(modo === 'hecha')}>
            Hecha
          </button>
          <button type="button" onClick={verNoVisitar} className={clasePestana(false)}>
            {textoNoVisitar}
          </button>
          <button type="button" aria-label="Borrar lo marcado" aria-pressed={modo === 'borrar'} onClick={() => setModo('borrar')} className={clasePestana(modo === 'borrar')}>
            Borrar
          </button>
        </div>
      ) : (
        !compu && (
          <button type="button" onClick={verNoVisitar} className={`${boton} mt-3 w-full`}>
            {textoNoVisitar}
          </button>
        )
      )}
      {seCierra && (
        <Link to="?cierre" className={`${botonGrande} mt-2.5`}>
          {salida.cerrada ? 'Ver el cierre' : 'Listo'}
        </Link>
      )}
    </section>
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
      <section aria-label="Lista">
        <h2 className="mb-2 px-1 titulo-parte">Territorio por territorio</h2>
        {anteriores.map(({ territorio, faltaron }) => (
          <p key={territorio.id} className="mb-3 px-1 text-base">
            El {territorio.numero} quedó a medias el {faltaron!.fecha.split('-').reverse().slice(0, 2).join('/')}. Conviene empezar por{' '}
            {faltaron!.cuadras.size === 1 ? 'la cuadra que faltó' : `las ${faltaron!.cuadras.size} cuadras que faltaron`}, en naranja.
          </p>
        ))}
        <div className={tarjeta}>
          <Resumen territorios={territorios} />
        </div>
        <div className="mt-2.5 flex flex-col gap-2.5">
          {territorios.map((t) => (
            <ListaCuadras key={t.territorio.id} datos={t} puedeMarcar={puedeMarcar} onTocar={(m, c) => tocar(t.territorio.id, m, c)} />
          ))}
        </div>
      </section>
    ),
  }

  return marco(
    <>
      <MapaAvance
        territorios={territorios}
        vecinos={vecinos}
        enteros={enteros}
        hoja={cerrando ? 'cierre' : 'marcar'}
        lugar={salida.lugar}
        noVisitar={noVisitar}
        onPintar={
          puedeMarcar && !cerrando
            ? (manzanas, si) => anotar(manzanas.map(({ territorioId, manzana }) => marcaDe(territorioId, manzana, si)))
            : undefined
        }
        borrando={modo === 'borrar'}
        onTocar={tocar}
        onCerca={setCerca}
        onTocarNoVisitar={verNoVisitar}
        marcandoPunto={edicion != null}
        onMarcarPunto={marcarPunto}
        punto={edicion?.punto ?? null}
        yo={ubicacion.posicion}
        recorrido={recorrido?.recorrido.trechos ?? null}
        tapado={tapado}
      />

      <h1 className="sr-only">
        Marcar manzanas, {deQuien || cuando}
      </h1>
      {!compu && !cerrando && <div className="absolute top-3.5 left-3.5 z-10">{cerrar('vidrio grid size-12 place-items-center rounded-full')}</div>}
      {recorrido && !cerrando && (
        <div className="pointer-events-none absolute inset-x-[70px] top-3.5 z-10 flex justify-center compu:top-4 compu:right-[76px] compu:left-auto">
          <ReferenciaRecorrido />
        </div>
      )}
      <div className={`absolute top-3.5 right-3.5 z-10 flex flex-col gap-2.5 compu:top-4 compu:right-4 ${cerrando ? 'max-md:hidden' : ''}`}>
        {puedeMarcar && (
          <button type="button" aria-label="Deshacer" title="Deshacer" disabled={pasos.length === 0} onClick={deshacer} className="vidrio grid size-12 place-items-center rounded-full disabled:text-suave/60">
            <Icono de="deshacer" className="size-[22px]" grosor={2.4} />
          </button>
        )}
        <div className="vidrio flex w-12 flex-col rounded-3xl py-[3px]">
          <Control
            icono="flecha"
            nombre={ubicacion.estado === 'apagada' ? 'Ver dónde estoy' : 'Dejar de mostrarme'}
            activo={ubicacion.estado !== 'apagada'}
            latiendo={ubicacion.estado === 'buscando'}
            onClick={ubicacion.estado === 'apagada' ? ubicacion.activar : ubicacion.apagar}
          />
          {!compu && !salida.cerrada && <Control icono="ruta" nombre="Recorrido" activo={panel === 'recorrido'} onClick={() => setPanel('recorrido')} />}
          {!compu && <Control icono="menu" nombre="Lista" activo={panel === 'lista'} onClick={() => setPanel('lista')} />}
        </div>
      </div>

      {cerrando ? (
        <Cierre salida={salida} territorios={territorios} noVisitar={noVisitar} sinMandar={sinMandar} sinInternet={sinInternet} volverA={volverA} hoja={ponerHoja} onEnteros={setEnteros} onCambio={recargar} />
      ) : compu ? (
        <div ref={ponerHoja} className={HOJA}>
          <div className="shrink-0 px-[18px] pt-5 pb-4">{marcando}</div>
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-[18px] pb-[18px]">
            {paneles.recorrido}
            <div ref={zonaNoVisitar}>{paneles['no-visitar']}</div>
            {paneles.lista}
          </div>
        </div>
      ) : (
        <div ref={ponerHoja} className={HOJA}>
          {panel === null ? (
            <div className="px-3.5 pt-2.5 pb-3.5">{marcando}</div>
          ) : (
            <>
              <div className="max-h-[46dvh] overflow-y-auto overscroll-contain px-3.5 pt-3 pb-3.5">{paneles[panel]}</div>
              {!edicion && (
                <div className="px-3.5 pb-3.5">
                  <button type="button" onClick={() => setPanel(null)} className={puedeMarcar ? botonGrande : `${boton} w-full`}>
                    {puedeMarcar ? 'Seguir marcando' : 'Volver al mapa'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>,
  )
}

/** Lo mismo que el mapa pero en una lista, por calle. */
function ListaCuadras({ datos, puedeMarcar, onTocar }: { datos: TerritorioEnSalida; puedeMarcar: boolean; onTocar: (m: Manzana, cuadra?: string) => void }) {
  return (
    <Desplegable titulo={`Lista del ${datos.territorio.numero}`}>
      <ol className="flex flex-col gap-3">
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
    </Desplegable>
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
