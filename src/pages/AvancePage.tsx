import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { claveCuadra, type Marca } from '../avance/avance'
import { COLOR_ANTERIOR, COLOR_FALTA, COLOR_HECHA, COLOR_NO_VISITAR, COLOR_YO } from '../avance/colores'
import { MapaAvance } from '../avance/MapaAvance'
import { PanelNoVisitar, type EdicionNoVisitar } from '../avance/PanelNoVisitar'
import { Resumen } from '../avance/Resumen'
import { useAvance, type TerritorioEnSalida } from '../avance/useAvance'
import { calleCorta, prepararZona } from '../calles/calles'
import type { Manzana } from '../calles/manzanas'
import { PanelRecorrido, type RecorridoElegido } from '../recorrido/PanelRecorrido'
import { boton, tarjeta } from '../salidas/estilos'
import { fechaDeSalida, horaCorta, hoyLocal } from '../salidas/salidas'
import { useUbicacion } from '../salidas/ubicacion'

/** Lejos de esto (en metros) de los territorios de la salida, un punto está mal marcado. */
const LEJOS = 60

/** Durante la salida: marcar las cuadras hechas, ver qué falta y las direcciones a no visitar. */
export function AvancePage() {
  const { fecha = '', id = '' } = useParams()
  return <Avance key={id} salidaId={Number(id)} fecha={fecha} />
}

function Avance({ salidaId, fecha }: { salidaId: number; fecha: string }) {
  const auth = useAuth()
  const perfil = auth.estado === 'con-sesion' ? auth.perfil : null
  const { estado, salida, noVisitar, red, territorios, marcar, recargar, sinMandar, sinInternet, error } = useAvance(salidaId, fecha)
  const ubicacion = useUbicacion()
  const [ultima, setUltima] = useState<Marca | null>(null)
  const zonaMapa = useRef<HTMLDivElement>(null)
  const [recorrido, setRecorrido] = useState<RecorridoElegido | null>(null)
  const [edicion, setEdicion] = useState<EdicionNoVisitar | null>(null)

  const volver = (
    <Link to={perfil?.rol === 'encargado' ? '/salidas' : '/mis-salidas'} className="text-lg underline">
      Volver a las salidas
    </Link>
  )
  if (estado !== 'listo' || !salida)
    return (
      <>
        {volver}
        <p role={estado === 'cargando' ? 'status' : 'alert'} className="mt-4 text-xl">
          {estado === 'cargando'
            ? 'Cargando las cuadras…'
            : estado === 'no-existe'
              ? 'Esa salida ya no existe.'
              : 'No se pudo cargar la salida. Abrila una vez con internet y después la vas a poder usar sin conexión.'}
        </p>
      </>
    )

  const esSuya = perfil?.rol === 'encargado' || salida.conductor_id === perfil?.id
  const puedeMarcar = esSuya && !salida.cerrada && salida.fecha <= hoyLocal()

  function tocar(territorioId: number, manzana: Manzana, clave?: string) {
    const t = territorios.find((x) => x.territorio.id === territorioId)
    if (!t || !puedeMarcar) return
    const elegidas = manzana.cuadras.filter((c) => !clave || c.clave === clave)
    const pendientes = elegidas.filter((c) => !t.hechas.has(claveCuadra(manzana, c)))
    // Si ya estaba todo hecho, se desmarca; si no, se completa lo que falta.
    const hechas = pendientes.length > 0
    const marca: Marca = { territorioId, manzana, cuadras: (hechas ? pendientes : elegidas).map((c) => c.clave), hechas }
    marcar(marca)
    setUltima(marca)
  }

  function deshacer() {
    if (!ultima) return
    marcar({ ...ultima, hechas: !ultima.hechas })
    setUltima(null)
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

  const anteriores = territorios.filter((t) => t.faltaron)

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Cuadras de la salida</h1>
          <p className="text-lg">
            {fechaDeSalida(salida.fecha)}, {horaCorta(salida.hora)}
            {salida.conductor_id !== perfil?.id && ` · ${salida.conductor}`}
          </p>
        </div>
        {volver}
      </div>

      {(sinInternet || sinMandar > 0) && (
        <p role="status" className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-lg text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {sinInternet
            ? sinMandar > 0
              ? 'Sin conexión: lo que marcás queda guardado en este celular y se manda solo cuando vuelva internet.'
              : 'Sin conexión: estás viendo lo último que se cargó. Podés seguir marcando.'
            : 'Guardando…'}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-3 text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {salida.cerrada && <p className="mb-3 text-lg">La salida está cerrada. Para cambiar las cuadras, primero reabrila.</p>}
      {!salida.cerrada && salida.fecha > hoyLocal() && <p className="mb-3 text-lg">Vas a poder marcar cuadras desde el día de la salida.</p>}
      {anteriores.map(({ territorio, faltaron }) => (
        <p key={territorio.id} className="mb-3 rounded-xl bg-orange-100 px-3 py-2 text-lg text-orange-900 dark:bg-orange-950 dark:text-orange-200">
          El {territorio.numero} quedó a medias el {faltaron!.fecha.split('-').reverse().slice(0, 2).join('/')}. Conviene empezar por{' '}
          {faltaron!.cuadras.size === 1 ? 'la cuadra que faltó' : `las ${faltaron!.cuadras.size} cuadras que faltaron`}, en naranja.
        </p>
      ))}

      <div className="grid gap-5 lg:grid-cols-[1fr_minmax(320px,420px)]">
        <div ref={zonaMapa} className="lg:sticky lg:top-4 lg:self-start">
          <MapaAvance
            territorios={territorios}
            lugar={salida.lugar}
            noVisitar={noVisitar}
            onTocarManzana={(t, m) => tocar(t, m)}
            onTocarCuadra={tocar}
            marcandoPunto={edicion != null}
            onMarcarPunto={marcarPunto}
            punto={edicion?.punto ?? null}
            yo={ubicacion.posicion}
            recorrido={recorrido?.recorrido.pasos ?? null}
          />
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-base" aria-label="Colores del mapa">
            <Color color={COLOR_HECHA}>Hecha</Color>
            <Color color={COLOR_FALTA}>Falta</Color>
            {anteriores.length > 0 && <Color color={COLOR_ANTERIOR}>Faltó la vez anterior</Color>}
            <Color color={COLOR_NO_VISITAR}>No visitar</Color>
            {ubicacion.posicion && <Color color={COLOR_YO}>Vos</Color>}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button type="button" onClick={ubicacion.estado === 'apagada' ? ubicacion.activar : ubicacion.apagar} className={boton}>
              {ubicacion.estado === 'apagada' ? 'Ver dónde estoy' : 'Dejar de mostrarme'}
            </button>
            {ubicacion.estado === 'buscando' && !ubicacion.error && <p role="status">Buscando tu ubicación…</p>}
          </div>
          {ubicacion.error && (
            <p role="alert" className="mt-2 text-lg text-red-700 dark:text-red-400">
              {ubicacion.error}
            </p>
          )}
          {puedeMarcar && !edicion && (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-lg">Tocá una manzana para marcarla entera. Para marcar una sola cuadra, acercá el mapa y tocá ese lado. Si la tocás de nuevo, se desmarca.</p>
              <button type="button" disabled={!ultima} onClick={deshacer} className={boton}>
                Deshacer
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <section aria-label="Cómo va" className={tarjeta}>
            <h2 className="mb-2 text-xl font-semibold">Cómo va</h2>
            {territorios.length === 0 && <p className="text-lg">Esta salida no tiene territorios en el mapa.</p>}
            <Resumen territorios={territorios} />
            {territorios.map((t) => (
              <ListaCuadras key={t.territorio.id} datos={t} puedeMarcar={puedeMarcar} onTocar={(m, c) => tocar(t.territorio.id, m, c)} />
            ))}
          </section>
          {!salida.cerrada && (
            <PanelRecorrido
              territorios={territorios}
              red={red}
              lugar={salida.lugar}
              yo={ubicacion.posicion}
              elegido={recorrido}
              onElegir={(r) => {
                setRecorrido(r)
                // En el celular el mapa queda más arriba.
                if (r) zonaMapa.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
              }}
            />
          )}
          <PanelNoVisitar
            lista={noVisitar}
            territorios={territorios}
            puedeEditar={esSuya}
            edicion={edicion}
            onEditar={setEdicion}
            territorioDelPunto={dePunto}
            onCambio={recargar}
          />
        </div>
      </div>
    </>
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
                <input type="checkbox" className="size-6 accent-green-600" disabled={!puedeMarcar} checked={datos.hechas.has(claveCuadra(m, c))} onChange={() => onTocar(m, c.clave)} />
                {c.clave === 'zona' ? 'Toda la zona' : c.calle ? calleCorta(c.calle) : 'Calle sin nombre'}
                {datos.faltaron?.cuadras.has(claveCuadra(m, c)) && <span className="text-base text-orange-700 dark:text-orange-400">faltó la vez anterior</span>}
              </label>
            ))}
          </li>
        ))}
      </ol>
    </details>
  )
}

function Color({ color, children }: { color: string; children: string }) {
  return (
    <li className="flex items-center gap-2">
      <span className="size-4 rounded-full" style={{ background: color }} />
      {children}
    </li>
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
