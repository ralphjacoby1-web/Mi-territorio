import { useCallback, useEffect, useState } from 'react'
import { Accion, Cuerpo, Dato, Datos, Lista, Mensaje, Renglon, Tarjeta } from '../Piezas'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { DIAS_MISMA_FRANJA, textoReciente, usoReciente, usosDe } from '../historial/historial'
import { sumarDias } from '../planilla/planilla'
import { cargarPedidos, responderPedido, type Pedido } from '../pedidos/pedidos'
import { aviso, boton, botonPeligro, campo, etiqueta } from '../salidas/estilos'
import { cargarSalidas, diaCorto, diaEnFrase, diaYMes, horaSinCero, hoyLocal, listaDe, textoDeError, type Salida } from '../salidas/salidas'

type Datos = { pedidos: Pedido[]; salidas: Salida[] }

/** Pantalla del encargado: aprobar o rechazar los territorios extra que piden los conductores. */
export function PedidosPage() {
  const { client } = useAuth()
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState(false)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)

  const traer = useCallback(async (): Promise<Datos> => {
    const pedidos = await cargarPedidos(client)
    // Las salidas cercanas sirven para avisar si el territorio se trabajó hace poco.
    const fechas = pedidos
      .filter((p) => p.estado === 'pendiente')
      .map((p) => p.fecha)
      .sort()
    const salidas = fechas.length
      ? await cargarSalidas(client, { desde: sumarDias(fechas[0], -DIAS_MISMA_FRANJA), hasta: sumarDias(fechas[fechas.length - 1], DIAS_MISMA_FRANJA) })
      : []
    return { pedidos, salidas }
  }, [client])

  useEffect(() => {
    let vigente = true
    const cargar = (alVolver: boolean) =>
      traer().then(
        (d) => vigente && setDatos(d),
        () => vigente && !alVolver && setError(true),
      )
    void cargar(false)
    // La app instalada queda abierta de fondo: al volver a ella se fija si hay pedidos nuevos.
    const alVolver = () => {
      if (document.visibilityState !== 'hidden') void cargar(true)
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      vigente = false
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [traer])

  async function responder(p: Pedido, aprobar: boolean, motivo: string) {
    setMensaje(null)
    try {
      await responderPedido(client, p.id, aprobar, motivo)
      setMensaje({ ok: true, texto: aprobar ? `Listo: el ${p.numero} se sumó a la salida de ${p.conductor}.` : `Se rechazó el pedido del ${p.numero}.` })
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    }
    // También si falló: puede que otro encargado ya lo haya respondido o que el conductor lo cancelara.
    await traer().then(setDatos, () => {})
  }

  const pendientes = datos?.pedidos.filter((p) => p.estado === 'pendiente') ?? []
  const respondidos = datos?.pedidos.filter((p) => p.estado !== 'pendiente') ?? []

  return (
    <div className="flex flex-col gap-4">
      {error && !datos && (
        <Mensaje ok={false} className="">
          No se pudieron cargar los pedidos. Revisá la conexión y volvé a entrar.
        </Mensaje>
      )}
      {!error && !datos && (
        <p role="status" className="px-1 text-lg">
          Cargando pedidos…
        </p>
      )}
      {mensaje && (
        <Mensaje ok={mensaje.ok} className="">
          {mensaje.texto}
        </Mensaje>
      )}
      {datos && pendientes.length === 0 && <p className="px-1 text-lg text-suave">No hay pedidos para responder.</p>}
      <ul aria-label="Pedidos para responder" className="flex flex-col gap-3 empty:hidden">
        {pendientes.map((p) => (
          <li key={p.id}>
            <TarjetaPedido pedido={p} salidas={datos?.salidas ?? []} onResponder={(aprobar, motivo) => responder(p, aprobar, motivo)} />
          </li>
        ))}
      </ul>
      {respondidos.length > 0 && (
        <section aria-label="Respondidos">
          <h2 className="mb-2 px-1 titulo-parte">Respondidos en las últimas dos semanas</h2>
          <Lista>
            {respondidos.map((p) => (
              <Renglon
                key={p.id}
                icono={p.estado === 'aprobado' ? 'listo' : 'cruz'}
                color={p.estado === 'aprobado' ? 'verde' : 'gris'}
                titulo={`Territorio ${p.numero}, ${p.conductor}`}
                detalle={`${p.estado === 'aprobado' ? 'Aprobado' : 'Rechazado'} para el ${diaYMes(p.fecha)}${p.motivo_rechazo ? `: ${p.motivo_rechazo}` : ''}`}
              />
            ))}
          </Lista>
        </section>
      )}
    </div>
  )
}

function TarjetaPedido({
  pedido: p,
  salidas,
  onResponder,
}: {
  pedido: Pedido
  salidas: Salida[]
  onResponder: (aprobar: boolean, motivo: string) => Promise<void>
}) {
  const [rechazando, setRechazando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const actual = salidas.find((s) => s.id === p.salida_id)?.territorios ?? []
  const uso = usoReciente(p.numero, p.fecha, p.hora, usosDe(salidas.filter((s) => s.id !== p.salida_id)))

  async function responder(aprobar: boolean) {
    setGuardando(true)
    await onResponder(aprobar, motivo)
    setGuardando(false)
  }

  return (
    <Tarjeta aria-label={`Pedido del territorio ${p.numero}`}>
      <Cuerpo>
        <h2 className="titulo-tarjeta">Territorio {p.numero}</h2>
        <p className="mt-0.5 text-lg text-suave">
          Lo pide {p.conductor} para {diaEnFrase(p.fecha)} a las {horaSinCero(p.hora)}
        </p>
        <Datos className="mt-3">
          <Dato nombre="Ya tiene">{actual.length ? listaDe(actual.map((t) => t.numero)) : 'Ninguno'}</Dato>
          <Dato nombre="Lo pidió">{cuando(p.fecha_pedido)}</Dato>
        </Datos>
        {uso && <p className={`mt-3 ${aviso}`}>{textoReciente({ numero: p.numero, uso }, p.fecha)}</p>}
      </Cuerpo>
      <Accion icono="listo" principal disabled={guardando} onClick={() => void responder(true)}>
        Aprobar
      </Accion>
      <Accion icono="cruz" disabled={guardando} onClick={() => setRechazando(true)}>
        Rechazar
      </Accion>
      {rechazando && (
        <Dialogo titulo={`Rechazar el pedido del ${p.numero}`} ancho="chico" onCerrar={() => setRechazando(false)}>
          <div className="flex flex-col gap-4">
            <label className={etiqueta}>
              Motivo (si querés)
              <input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} className={campo} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={guardando} onClick={() => void responder(false)} className={`${botonPeligro} flex-1`}>
                Rechazar el pedido
              </button>
              <button type="button" onClick={() => setRechazando(false)} className={boton}>
                Volver
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </Tarjeta>
  )
}

function cuando(momento: string): string {
  const fecha = new Date(momento)
  const hora = fecha.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
  const dia = hoyLocal(fecha)
  return dia === hoyLocal() ? `Hoy a las ${hora}` : `${diaCorto(dia)}, ${hora}`
}
