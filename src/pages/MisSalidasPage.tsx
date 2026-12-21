import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { EnlaceAvance } from '../avance/EnlaceAvance'
import { CerrarSalida } from '../historial/CerrarSalida'
import { DIAS_MISMA_FRANJA, sePuedeCerrar } from '../historial/historial'
import { PedirExtra } from '../pedidos/PedirExtra'
import { sumarDias } from '../planilla/planilla'
import { CambiarLugar } from '../salidas/CambiarLugar'
import { MapaSalida } from '../salidas/MapaSalida'
import { TarjetaSalida } from '../salidas/TarjetaSalida'
import {
  cargarLugares,
  cargarSalidas,
  fechaDeSalida,
  guardarMisSalidas,
  hoyLocal,
  leerMisSalidas,
  textoDeError,
  type Lugar,
  type Salida,
} from '../salidas/salidas'
import { boton, botonActivo, botonPrincipal } from '../salidas/estilos'
import { distanciaEnMetros, enlaceComoLlegar, textoDistancia, useUbicacion } from '../salidas/ubicacion'

type Estado = { tipo: 'cargando' } | { tipo: 'error' } | { tipo: 'listo'; salidas: Salida[]; sinInternet: boolean }

/** Lo que se va eligiendo mientras se cambia el lugar de encuentro de la salida elegida. */
type Cambio = { lugares: Lugar[]; lugarId: number | null; punto: { lat: number; lng: number } | null }

/** Las salidas que conduce el usuario, con sus territorios y el lugar de encuentro en el mapa. */
export function MisSalidasPage() {
  const auth = useAuth()
  const usuarioId = auth.estado === 'con-sesion' ? auth.perfil.id : ''
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [territorios, setTerritorios] = useState<Territorio[]>([])
  const [elegida, setElegida] = useState<number | null>(null)
  const [cambio, setCambio] = useState<Cambio | null>(null)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const [centrar, setCentrar] = useState(0)
  const ubicacion = useUbicacion()
  const zonaMapa = useRef<HTMLDivElement>(null)

  // También las últimas dos semanas, para cerrar las que quedaron abiertas.
  const traer = useCallback(() => cargarSalidas(auth.client, { desde: sumarDias(hoyLocal(), -DIAS_MISMA_FRANJA), soloMias: true }), [auth.client])

  useEffect(() => {
    let vigente = true
    traer()
      .then((salidas) => {
        if (!vigente) return
        guardarMisSalidas(usuarioId, salidas)
        setEstado({ tipo: 'listo', salidas, sinInternet: false })
        setElegida(proximas(salidas)[0]?.id ?? null)
      })
      .catch(() => {
        if (!vigente) return
        const guardadas = leerMisSalidas(usuarioId)
        if (guardadas) {
          setEstado({ tipo: 'listo', salidas: guardadas, sinInternet: true })
          setElegida(proximas(guardadas)[0]?.id ?? null)
        } else setEstado({ tipo: 'error' })
      })
    cargarTerritorios(auth.client)
      .then((t) => vigente && setTerritorios(t))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [auth.client, usuarioId, traer])

  const recargar = useCallback(async () => {
    const nuevas = await traer()
    guardarMisSalidas(usuarioId, nuevas)
    setEstado({ tipo: 'listo', salidas: nuevas, sinInternet: false })
  }, [traer, usuarioId])

  const todas = estado.tipo === 'listo' ? estado.salidas : []
  const salidas = proximas(todas)
  const sinCerrar = todas.filter((s) => s.fecha < hoyLocal() && sePuedeCerrar(s))
  const actual = salidas.find((s) => s.id === elegida) ?? null
  const sinInternet = estado.tipo === 'listo' && estado.sinInternet
  const lugaresDelMapa = cambio ? cambio.lugares : actual?.lugar ? [actual.lugar] : []
  const lugarDelMapa = cambio ? (cambio.punto ? null : cambio.lugarId) : (actual?.lugar?.id ?? null)

  async function empezarCambio(s: Salida) {
    setMensaje(null)
    try {
      const lugares = await cargarLugares(auth.client)
      setElegida(s.id)
      setCambio({ lugares, lugarId: s.lugar?.id ?? null, punto: null })
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err, 'No se pudieron cargar los lugares. Probá de nuevo.') })
    }
  }

  function lugarCambiado(lugar: Lugar) {
    const nuevas = todas.map((s) => (s.id === elegida ? { ...s, lugar } : s))
    guardarMisSalidas(usuarioId, nuevas)
    setEstado({ tipo: 'listo', salidas: nuevas, sinInternet: false })
    setCambio(null)
    setMensaje({ ok: true, texto: `Listo: se juntan en ${lugar.nombre}. Ya le avisamos al encargado de territorios.` })
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Mis salidas</h1>
        <Link to="/" className="text-lg underline">
          Volver al inicio
        </Link>
      </div>
      {estado.tipo === 'cargando' && (
        <p role="status" className="text-xl">
          Cargando tus salidas…
        </p>
      )}
      {estado.tipo === 'error' && (
        <p role="alert" className="text-xl text-red-700 dark:text-red-400">
          No se pudieron cargar tus salidas. Revisá la conexión y volvé a entrar.
        </p>
      )}
      {estado.tipo === 'listo' && estado.sinInternet && (
        <p role="status" className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-lg text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Sin conexión: estás viendo lo último que se cargó.
        </p>
      )}
      {sinCerrar.length > 0 && (
        <section aria-label="Falta cerrar" className="mb-6">
          <h2 className="mb-2 text-2xl font-bold">Falta cerrar</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {sinCerrar.map((s) => (
              <li key={s.id}>
                <p className="mb-1 text-xl font-semibold">{fechaDeSalida(s.fecha)}</p>
                <TarjetaSalida salida={s} mostrarConductor={false}>
                  <EnlaceAvance salida={s}>Marcar cuadras</EnlaceAvance>
                  <CerrarSalida salida={s} onCambio={recargar} />
                </TarjetaSalida>
              </li>
            ))}
          </ul>
        </section>
      )}
      {estado.tipo === 'listo' && salidas.length === 0 && <p className="text-xl">No tenés salidas asignadas por ahora.</p>}
      {mensaje && (
        <p
          role={mensaje.ok ? 'status' : 'alert'}
          className={`mb-3 text-lg ${mensaje.ok ? 'text-green-800 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}
        >
          {mensaje.texto}
        </p>
      )}
      {salidas.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
          {cambio && actual ? (
            <CambiarLugar
              salida={actual}
              lugares={cambio.lugares}
              lugarId={cambio.lugarId}
              punto={cambio.punto}
              onElegirLugar={(id) => setCambio({ ...cambio, lugarId: id, punto: null })}
              onLugarNuevo={(l) =>
                setCambio({ lugares: [...cambio.lugares, l].sort((a, b) => a.nombre.localeCompare(b.nombre)), lugarId: l.id, punto: null })
              }
              onCambiado={lugarCambiado}
              onCancelar={() => setCambio(null)}
            />
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Tus próximas salidas">
              {salidas.map((s) => (
                <li key={s.id}>
                  <p className="mb-1 text-xl font-semibold">{fechaDeSalida(s.fecha)}</p>
                  <TarjetaSalida salida={s} mostrarConductor={false} elegida={s.id === elegida}>
                    <Acciones
                      salida={s}
                      enElMapa={s.id === elegida}
                      onVerEnElMapa={() => {
                        setElegida(s.id)
                        zonaMapa.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
                      }}
                      // Sin internet no se puede guardar el cambio ni avisarle al encargado.
                      onCambiarLugar={sinInternet ? null : () => void empezarCambio(s)}
                    />
                    <PedirExtra salida={s} territorios={territorios} onAprobado={recargar} />
                    <EnlaceAvance salida={s}>Marcar cuadras</EnlaceAvance>
                    <CerrarSalida salida={s} onCambio={recargar} />
                  </TarjetaSalida>
                </li>
              ))}
            </ul>
          )}
          {actual && (
            <div ref={zonaMapa} className="lg:sticky lg:top-4 lg:self-start">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {ubicacion.estado === 'apagada' ? (
                  <button type="button" onClick={ubicacion.activar} className={botonPrincipal}>
                    Ver dónde estoy
                  </button>
                ) : (
                  <>
                    <button type="button" onClick={() => setCentrar((n) => n + 1)} disabled={!ubicacion.posicion} className={boton}>
                      Centrar en mí
                    </button>
                    <button type="button" onClick={ubicacion.apagar} className={boton}>
                      Dejar de mostrarme
                    </button>
                  </>
                )}
                {ubicacion.estado === 'buscando' && !ubicacion.error && (
                  <p role="status" className="text-lg">
                    Buscando tu ubicación…
                  </p>
                )}
                {ubicacion.posicion && !cambio && actual.lugar?.lat != null && actual.lugar.lng != null && (
                  <p className="text-lg font-medium">
                    Estás a {textoDistancia(distanciaEnMetros(ubicacion.posicion, { lat: actual.lugar.lat, lng: actual.lugar.lng }))} de {actual.lugar.nombre}, en
                    línea recta
                  </p>
                )}
              </div>
              {ubicacion.error && (
                <p role="alert" className="mb-2 text-lg text-red-700 dark:text-red-400">
                  {ubicacion.error}
                </p>
              )}
              <MapaSalida
                territorios={territorios}
                seleccionados={actual.territorios.map((t) => t.numero)}
                lugares={lugaresDelMapa}
                lugarElegido={lugarDelMapa}
                onElegirLugar={cambio ? (id) => setCambio({ ...cambio, lugarId: id, punto: null }) : undefined}
                marcandoPunto={cambio != null}
                onMarcarPunto={(lat, lng) => setCambio((c) => c && { ...c, punto: { lat, lng } })}
                puntoNuevo={cambio?.punto ?? null}
                acercarALoElegido
                yo={ubicacion.posicion}
                centrarEnYo={centrar}
                className="h-[60vh] min-h-[360px] w-full rounded-2xl"
              />
            </div>
          )}
        </div>
      )}
    </>
  )
}

/** Las de hoy en adelante. */
function proximas(salidas: Salida[]): Salida[] {
  return salidas.filter((s) => s.fecha >= hoyLocal())
}

function Acciones({
  salida,
  enElMapa,
  onVerEnElMapa,
  onCambiarLugar,
}: {
  salida: Salida
  enElMapa: boolean
  onVerEnElMapa: () => void
  onCambiarLugar: (() => void) | null
}) {
  const comoLlegar = enlaceComoLlegar(salida.lugar)
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {comoLlegar && (
        <a href={comoLlegar} target="_blank" rel="noreferrer" className={`${botonPrincipal} inline-flex items-center`}>
          Cómo llegar
        </a>
      )}
      <button type="button" onClick={onVerEnElMapa} aria-pressed={enElMapa} className={enElMapa ? botonActivo : boton}>
        {enElMapa ? 'En el mapa' : 'Ver en el mapa'}
      </button>
      {onCambiarLugar && !salida.por_telefono && !salida.cerrada && (
        <button type="button" onClick={onCambiarLugar} className={boton}>
          Cambiar el lugar
        </button>
      )}
    </div>
  )
}
