import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { EnlaceAvance } from '../avance/EnlaceAvance'
import { useCompu } from '../compu'
import { CerrarSalida } from '../historial/CerrarSalida'
import { DIAS_MISMA_FRANJA, sePuedeCerrar } from '../historial/historial'
import { Icono, type NombreIcono } from '../Iconos'
import { useMiUbicacion, useResaltar } from '../mapa/contexto'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { PedirExtra } from '../pedidos/PedirExtra'
import { Accion, Lista, Mensaje, Renglon, RenglonAccion } from '../Piezas'
import { sumarDias } from '../planilla/planilla'
import { CambiarLugar } from '../salidas/CambiarLugar'
import { aviso } from '../salidas/estilos'
import { MapaSalida } from '../salidas/MapaSalida'
import {
  cargarLugares,
  cargarSalidas,
  diaCorto,
  dondeEs,
  guardarMisSalidas,
  horaSinCero,
  hoyLocal,
  leerMisSalidas,
  listaDe,
  llevaTerritorios,
  textoDeError,
  type Lugar,
  type Salida,
} from '../salidas/salidas'
import { TarjetaSalida } from '../salidas/TarjetaSalida'
import { distanciaEnMetros, enlaceComoLlegar } from '../salidas/ubicacion'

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
  /** En el celular, si el mapa de la salida está agrandado. */
  const [grande, setGrande] = useState(false)
  const ubicacion = useMiUbicacion(true)
  const compu = useCompu()
  const arriba = useRef<HTMLSpanElement>(null)

  // También las últimas dos semanas, para cerrar las que quedaron abiertas.
  const traer = useCallback(() => cargarSalidas(auth.client, { desde: sumarDias(hoyLocal(), -DIAS_MISMA_FRANJA), soloMias: true }), [auth.client])

  useEffect(() => {
    let vigente = true
    traer()
      .then((salidas) => {
        if (!vigente) return
        guardarMisSalidas(usuarioId, salidas)
        setEstado({ tipo: 'listo', salidas, sinInternet: false })
      })
      .catch(() => {
        if (!vigente) return
        const guardadas = leerMisSalidas(usuarioId)
        setEstado(guardadas ? { tipo: 'listo', salidas: guardadas, sinInternet: true } : { tipo: 'error' })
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
  const siguen = proximas(todas)
  const sinCerrar = todas.filter((s) => s.fecha < hoyLocal() && sePuedeCerrar(s))
  const disponibles = [...siguen, ...sinCerrar]
  const actual = disponibles.find((s) => s.id === elegida) ?? disponibles[0] ?? null
  const sinInternet = estado.tipo === 'listo' && estado.sinInternet
  const lugar = actual?.lugar?.lat != null && actual.lugar.lng != null ? { ...actual.lugar, lat: actual.lugar.lat, lng: actual.lugar.lng } : null
  const comoLlegar = enlaceComoLlegar(lugar)
  const esAnterior = actual != null && actual.fecha < hoyLocal()
  const sinCerrarDemas = esAnterior ? 'También falta cerrar' : 'Falta cerrar'

  // En la compu la salida se ve en el mapa de atrás.
  useResaltar(
    actual && !cambio
      ? {
          elegidos: actual.territorios.map((t) => t.numero),
          otros: siguen.filter((s) => s.id !== actual.id).flatMap((s) => s.territorios.map((t) => t.numero)),
          lugar: actual.lugar,
        }
      : null,
  )

  function elegir(id: number) {
    setElegida(id)
    setMensaje(null)
    setGrande(false)
    arriba.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }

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
    const nuevas = todas.map((s) => (s.id === actual?.id ? { ...s, lugar } : s))
    guardarMisSalidas(usuarioId, nuevas)
    setEstado({ tipo: 'listo', salidas: nuevas, sinInternet: false })
    setCambio(null)
    setMensaje({ ok: true, texto: `Listo: se juntan en ${lugar.nombre}. Ya le avisamos al encargado de territorios.` })
  }

  const renglon = (s: Salida) => (
    <Renglon
      key={s.id}
      icono={s.fecha < hoyLocal() ? 'reloj' : 'salidas'}
      color={s.fecha < hoyLocal() ? 'naranja' : 'azul'}
      titulo={`${diaCorto(s.fecha)}, a las ${horaSinCero(s.hora)}`}
      detalle={[dondeEs(s), llevaTerritorios(s) ? listaDe(s.territorios.map((t) => t.numero)) : ''].filter(Boolean).join(', ')}
      onClick={() => elegir(s.id)}
    />
  )
  const mapaDeLaSalida = actual && (
    <MapaSalida
      territorios={territorios}
      seleccionados={actual.territorios.map((t) => t.numero)}
      lugares={cambio ? cambio.lugares : actual.lugar ? [actual.lugar] : []}
      lugarElegido={cambio ? (cambio.punto ? null : cambio.lugarId) : (actual.lugar?.id ?? null)}
      onElegirLugar={cambio ? (id) => setCambio({ ...cambio, lugarId: id, punto: null }) : undefined}
      marcandoPunto={cambio != null}
      onMarcarPunto={(lat, lng) => setCambio((c) => c && { ...c, punto: { lat, lng } })}
      puntoNuevo={cambio?.punto ?? null}
      acercarALoElegido
      yo={ubicacion.posicion}
      centrarEnYo={centrar}
      quieto={!cambio && !grande}
      className={cambio ? 'h-[320px] w-full rounded-3xl' : `${grande ? 'h-[56dvh]' : 'h-[172px]'} w-full`}
    />
  )

  return (
    <div className="flex flex-col gap-4">
      <span ref={arriba} className="-mb-4 block scroll-mt-4" />
      {estado.tipo === 'cargando' && (
        <p role="status" className="px-1 text-lg">
          Cargando tus salidas…
        </p>
      )}
      {estado.tipo === 'error' && (
        <Mensaje ok={false} className="">
          No se pudieron cargar tus salidas. Revisá la conexión y volvé a entrar.
        </Mensaje>
      )}
      {sinInternet && (
        <p role="status" className={aviso}>
          Sin conexión: estás viendo lo último que se cargó.
        </p>
      )}
      {estado.tipo === 'listo' && siguen.length === 0 && <p className="px-1 text-lg text-suave">No tenés salidas asignadas por ahora.</p>}
      {mensaje && (
        <Mensaje ok={mensaje.ok} className="">
          {mensaje.texto}
        </Mensaje>
      )}

      {actual && cambio && (
          <CambiarLugar
            salida={actual}
            lugares={cambio.lugares}
            lugarId={cambio.lugarId}
            punto={cambio.punto}
            onElegirLugar={(id) => setCambio({ ...cambio, lugarId: id, punto: null })}
            onLugarNuevo={(l) => setCambio({ lugares: [...cambio.lugares, l].sort((a, b) => a.nombre.localeCompare(b.nombre)), lugarId: l.id, punto: null })}
            onCambiado={lugarCambiado}
            onCancelar={() => setCambio(null)}
          >
            {mapaDeLaSalida}
          </CambiarLugar>
      )}

      {actual && !cambio && (
        <>
          {esAnterior && !actual.cerrada && <h2 className="-mb-1.5 px-1 titulo-parte">Falta cerrar</h2>}
          <TarjetaSalida
            salida={actual}
            titulo={`${diaCorto(actual.fecha)} a las ${horaSinCero(actual.hora)}`}
            metros={ubicacion.posicion && lugar && distanciaEnMetros(ubicacion.posicion, lugar)}
            mapa={
              !compu &&
              llevaTerritorios(actual) && (
                <div className="relative -mx-3.5 -mt-3.5 mb-1.5 w-[calc(100%+28px)] flex-none overflow-hidden bg-fondo">
                  {mapaDeLaSalida}
                  {!grande && <button type="button" aria-label="Agrandar el mapa" onClick={() => setGrande(true)} className="absolute inset-0 z-10" />}
                  <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-2">
                    <BotonMapa icono={grande ? 'abajo' : 'ampliar'} nombre={grande ? 'Achicar el mapa' : 'Ver el mapa más grande'} onClick={() => setGrande((g) => !g)} />
                    {ubicacion.estado === 'apagada' ? (
                      <BotonMapa icono="flecha" nombre="Ver dónde estoy" onClick={ubicacion.activar} />
                    ) : (
                      <BotonMapa icono="flecha" nombre="Centrar en mí" azul disabled={!ubicacion.posicion} onClick={() => setCentrar((n) => n + 1)} />
                    )}
                  </div>
                </div>
              )
            }
          >
            <EnlaceAvance salida={actual} marcar principal={!esAnterior} />
            {comoLlegar && !esAnterior && (
              <Accion icono="flecha" href={comoLlegar}>
                Cómo llegar
              </Accion>
            )}
            <CerrarSalida salida={actual} principal={esAnterior} onCambio={recargar} />
          </TarjetaSalida>
          {ubicacion.estado === 'buscando' && !ubicacion.error && (
            <p role="status" className="px-1 text-base text-suave">
              Buscando tu ubicación…
            </p>
          )}
          {ubicacion.error && (
            <Mensaje ok={false} className="">
              {ubicacion.error}
            </Mensaje>
          )}
          {/* Sin internet no se puede guardar el cambio ni avisarle al encargado. */}
          {!sinInternet && !esAnterior && (
            <Lista className="empty:hidden" aria-label="Otras cosas para hacer">
              {!actual.por_telefono && !actual.cerrada && (
                <RenglonAccion icono="lugar" onClick={() => void empezarCambio(actual)}>
                  Cambiar el lugar de encuentro
                </RenglonAccion>
              )}
              <PedirExtra key={actual.id} salida={actual} territorios={territorios} onAprobado={recargar} />
            </Lista>
          )}
        </>
      )}

      {!cambio && sinCerrar.some((s) => s !== actual) && (
        <section aria-label={sinCerrarDemas}>
          <h2 className="mb-2 px-1 titulo-parte">{sinCerrarDemas}</h2>
          <Lista>{sinCerrar.filter((s) => s !== actual).map(renglon)}</Lista>
        </section>
      )}
      {!cambio && siguen.some((s) => s !== actual) && (
        <section aria-label="Próximas">
          <h2 className="mb-2 px-1 titulo-parte">Próximas</h2>
          <Lista>{siguen.filter((s) => s !== actual).map(renglon)}</Lista>
        </section>
      )}
    </div>
  )
}

/** Un botón redondo de vidrio sobre el mapa. */
function BotonMapa({ icono, nombre, azul, disabled, onClick }: { icono: NombreIcono; nombre: string; azul?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={nombre} title={nombre} disabled={disabled} onClick={onClick} className={`vidrio grid size-11 place-items-center rounded-full disabled:animate-pulse ${azul ? 'text-enlace' : ''}`}>
      <Icono de={icono} className="size-5" />
    </button>
  )
}

/** Las de hoy en adelante. */
function proximas(salidas: Salida[]): Salida[] {
  return salidas.filter((s) => s.fecha >= hoyLocal())
}
