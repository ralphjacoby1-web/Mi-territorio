import { useCallback, useEffect, useRef, useState } from 'react'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { DIAS_MISMA_FRANJA, textoReciente, usoReciente, usosDe, type Uso } from '../historial/historial'
import type { Territorio } from '../mapa/territorios'
import { sumarDias } from '../planilla/planilla'
import { boton, botonPrincipal, campo } from '../salidas/estilos'
import { cargarSalidas, textoDeError, type Salida } from '../salidas/salidas'
import { cancelarPedido, cargarEntregados, cargarPedidos, pedirTerritorio, sugerencias, textoCercania, type Pedido } from './pedidos'

/** Cada cuánto se fija si respondieron, mientras hay un pedido esperando. */
const ESPERA_MS = 30_000

/** En una salida del conductor: pedir otro territorio y ver qué le respondieron. */
export function PedirExtra({ salida, territorios, onAprobado }: { salida: Salida; territorios: Territorio[]; onAprobado: () => Promise<void> | void }) {
  const { client } = useAuth()
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [opciones, setOpciones] = useState<{ usos: Uso[]; entregados: number[] } | null>(null)
  const [numero, setNumero] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  const actualizar = useCallback(async () => setPedidos(await cargarPedidos(client, salida.id)), [client, salida.id])

  useEffect(() => {
    let vigente = true
    // Sin internet no se muestran los pedidos; la salida se sigue viendo.
    cargarPedidos(client, salida.id).then(
      (p) => vigente && setPedidos(p),
      () => {},
    )
    return () => {
      vigente = false
    }
  }, [client, salida.id])

  // Mientras espera respuesta, se fija cada tanto y al volver a la app.
  const hayPendientes = pedidos.some((p) => p.estado === 'pendiente')
  useEffect(() => {
    if (!hayPendientes) return
    const mirar = () => {
      if (document.visibilityState !== 'hidden') void actualizar().catch(() => {})
    }
    const reloj = setInterval(mirar, ESPERA_MS)
    document.addEventListener('visibilitychange', mirar)
    return () => {
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', mirar)
    }
  }, [hayPendientes, actualizar])

  // Un pedido aprobado que todavía no figura en la salida: hay que volver a traerla (una sola vez).
  const avisados = useRef(new Set<number>())
  useEffect(() => {
    const nuevos = pedidos.filter((p) => p.estado === 'aprobado' && !salida.territorios.some((t) => t.id === p.territorio_id) && !avisados.current.has(p.id))
    if (nuevos.length === 0) return
    for (const p of nuevos) avisados.current.add(p.id)
    void Promise.resolve(onAprobado()).catch(() => {})
  }, [pedidos, salida.territorios, onAprobado])

  async function hacer(accion: () => Promise<void>) {
    setError('')
    setOcupado(true)
    try {
      await accion()
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setOcupado(false)
    }
  }

  const abrir = () =>
    hacer(async () => {
      const [salidas, entregados] = await Promise.all([
        cargarSalidas(client, { desde: sumarDias(salida.fecha, -DIAS_MISMA_FRANJA), hasta: sumarDias(salida.fecha, DIAS_MISMA_FRANJA) }),
        cargarEntregados(client),
      ])
      setOpciones({ usos: usosDe(salidas.filter((s) => s.id !== salida.id)), entregados })
    })

  const pedir = (n: number) =>
    hacer(async () => {
      await pedirTerritorio(client, salida.id, n)
      setOpciones(null)
      setNumero('')
      await actualizar()
    })

  const sePuedePedir = !salida.cerrada && !salida.por_telefono
  if (!sePuedePedir && pedidos.length === 0) return null

  const pendientes = pedidos.filter((p) => p.estado === 'pendiente').map((p) => p.numero)
  const sugeridos = opciones
    ? sugerencias(salida, territorios, opciones.usos, [...pendientes, ...territorios.filter((t) => opciones.entregados.includes(t.id)).map((t) => t.numero)])
    : []
  const escrito = Number(numero)
  const reciente = opciones && escrito ? usoReciente(escrito, salida.fecha, salida.hora, opciones.usos) : null

  const aviso = error && (
    <p role="alert" className="text-base text-red-700 dark:text-red-400">
      {error}
    </p>
  )

  return (
    <div className="mt-3 flex flex-col gap-3">
      {pedidos.length > 0 && (
        <ul aria-label="Territorios pedidos" className="flex flex-col gap-2 text-lg">
          {pedidos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <strong>Territorio {p.numero}:</strong> {p.estado === 'pendiente' && 'esperando respuesta'}
                {p.estado === 'aprobado' && <span className="text-green-800 dark:text-green-400">aprobado ✓</span>}
                {p.estado === 'rechazado' && `no se aprobó${p.motivo_rechazo ? ` (${p.motivo_rechazo})` : ''}`}
              </span>
              {p.estado === 'pendiente' && (
                <button
                  type="button"
                  disabled={ocupado}
                  aria-label={`Cancelar el pedido del ${p.numero}`}
                  onClick={() =>
                    void hacer(async () => {
                      await cancelarPedido(client, p.id)
                      await actualizar()
                    })
                  }
                  className={boton}
                >
                  Cancelar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {sePuedePedir && (
        <button type="button" disabled={ocupado} onClick={() => void abrir()} className={`${boton} self-start`}>
          Pedir territorio extra
        </button>
      )}
      {sePuedePedir && opciones && (
        <Dialogo titulo="Pedir territorio extra" onCerrar={() => setOpciones(null)}>
          <div className="flex flex-col gap-4">
            {sugeridos.length > 0 && (
              <>
                <p className="text-lg font-medium">Los más cercanos. Tocá el que querés pedir:</p>
                <div className="flex flex-wrap gap-2">
                  {sugeridos.map(({ territorio: t, metros }) => (
                    <button
                      key={t.numero}
                      type="button"
                      disabled={ocupado}
                      aria-label={`Pedir el ${t.numero}`}
                      onClick={() => void pedir(t.numero)}
                      className={boton}
                    >
                      <strong>{t.numero}</strong>
                      {[textoCercania(metros), t.tipo ?? ''].filter(Boolean).map((x) => ` · ${x}`)}
                    </button>
                  ))}
                </div>
              </>
            )}
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (escrito) void pedir(escrito)
              }}
            >
              <label className="flex flex-col gap-1 text-lg font-medium">
                Otro número
                <input inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ''))} className={`${campo} max-w-32`} />
              </label>
              <button type="submit" disabled={ocupado || !escrito} className={botonPrincipal}>
                Pedir
              </button>
              <button type="button" onClick={() => setOpciones(null)} className={boton}>
                Cerrar
              </button>
            </form>
            {reciente && (
              <p role="status" className="rounded-2xl bg-amber-100 px-4 py-2.5 text-base text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                {textoReciente({ numero: escrito, uso: reciente }, salida.fecha)} Lo podés pedir igual.
              </p>
            )}
            {aviso}
          </div>
        </Dialogo>
      )}
      {!opciones && aviso}
    </div>
  )
}
