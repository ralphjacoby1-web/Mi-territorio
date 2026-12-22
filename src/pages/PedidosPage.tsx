import { useCallback, useEffect, useState } from 'react'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { DIAS_MISMA_FRANJA, textoReciente, usoReciente, usosDe } from '../historial/historial'
import { sumarDias } from '../planilla/planilla'
import { cargarPedidos, responderPedido, type Pedido } from '../pedidos/pedidos'
import { boton, botonPeligro, botonPrincipal, campo, etiqueta, tarjeta } from '../salidas/estilos'
import { cargarSalidas, fechaDeSalida, horaCorta, hoyLocal, textoDeError, type Salida } from '../salidas/salidas'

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
    <>
      {error && !datos && (
        <p role="alert" className="text-xl text-red-700 dark:text-red-400">
          No se pudieron cargar los pedidos. Revisá la conexión y volvé a entrar.
        </p>
      )}
      {!error && !datos && (
        <p role="status" className="text-xl">
          Cargando pedidos…
        </p>
      )}
      {mensaje && (
        <p
          role={mensaje.ok ? 'status' : 'alert'}
          className={`mb-3 text-lg ${mensaje.ok ? 'text-green-800 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}
        >
          {mensaje.texto}
        </p>
      )}
      {datos && pendientes.length === 0 && <p className="text-xl">No hay pedidos para responder.</p>}
      <ul aria-label="Pedidos para responder" className="flex flex-col gap-4">
        {pendientes.map((p) => (
          <li key={p.id}>
            <TarjetaPedido pedido={p} salidas={datos?.salidas ?? []} onResponder={(aprobar, motivo) => responder(p, aprobar, motivo)} />
          </li>
        ))}
      </ul>
      {respondidos.length > 0 && (
        <section aria-label="Respondidos" className="mt-8">
          <h2 className="mb-2 font-titulo text-2xl leading-tight font-medium tracking-tight">Respondidos en las últimas dos semanas</h2>
          <ul className={`${tarjeta} flex flex-col gap-2 text-lg`}>
            {respondidos.map((p) => (
              <li key={p.id}>
                <strong>Territorio {p.numero}</strong> · {p.conductor}, {diaYMes(p.fecha)}:{' '}
                {p.estado === 'aprobado' ? 'aprobado' : `rechazado${p.motivo_rechazo ? ` (${p.motivo_rechazo})` : ''}`}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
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
    <article aria-label={`Pedido del territorio ${p.numero}`} className={tarjeta}>
      <p className="font-titulo text-2xl leading-tight font-medium tracking-tight">
        Territorio {p.numero} <span className="font-semibold">· {p.conductor}</span>
      </p>
      <p className="mt-1 text-lg">
        Para la salida de {fechaEnFrase(p.fecha)}, {horaCorta(p.hora)}.{' '}
        {actual.length ? `Ya tiene: ${actual.map((t) => t.numero).join(', ')}.` : 'Todavía no tiene territorios.'}
      </p>
      <p className="text-base text-suave">Lo pidió {cuando(p.fecha_pedido)}.</p>
      {uso && (
        <p className="mt-2 rounded-2xl bg-amber-100 px-4 py-2.5 text-base text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {textoReciente({ numero: p.numero, uso }, p.fecha)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={guardando} onClick={() => void responder(true)} className={botonPrincipal}>
          Aprobar
        </button>
        <button type="button" disabled={guardando} onClick={() => setRechazando(true)} className={boton}>
          Rechazar
        </button>
      </div>
      {rechazando && (
        <Dialogo titulo={`Rechazar el pedido del ${p.numero}`} ancho="chico" onCerrar={() => setRechazando(false)}>
          <div className="flex flex-col gap-4">
            <label className={etiqueta}>
              Motivo (si querés)
              <input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} className={campo} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={guardando} onClick={() => void responder(false)} className={botonPeligro}>
                Rechazar el pedido
              </button>
              <button type="button" onClick={() => setRechazando(false)} className={boton}>
                Volver
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </article>
  )
}

/** "hoy, lunes 21 de diciembre": fechaDeSalida en medio de una frase. */
function fechaEnFrase(fecha: string): string {
  const texto = fechaDeSalida(fecha)
  return texto.charAt(0).toLowerCase() + texto.slice(1)
}

function diaYMes(fecha: string): string {
  const [, m, d] = fecha.split('-').map(Number)
  return `${d}/${m}`
}

function cuando(momento: string): string {
  const fecha = new Date(momento)
  const hora = fecha.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
  const dia = hoyLocal(fecha)
  return dia === hoyLocal() ? `hoy a las ${hora}` : `el ${diaYMes(dia)} a las ${hora}`
}
