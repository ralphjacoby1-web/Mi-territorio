import { useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { ResumenAlCerrar } from '../avance/Resumen'
import { boton, botonActivo, botonPrincipal } from '../salidas/estilos'
import { textoDeError, type Salida } from '../salidas/salidas'
import { cerrarSalida, reabrirSalida, sePuedeCerrar } from './historial'

/** Al terminar la salida se marca qué territorios se trabajaron y quedan en el historial. */
export function CerrarSalida({ salida, onCambio }: { salida: Salida; onCambio: () => Promise<void> | void }) {
  const auth = useAuth()
  const [abierto, setAbierto] = useState(false)
  const [noTrabajados, setNoTrabajados] = useState<number[]>([])
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  async function hacer(accion: () => Promise<void>) {
    setError('')
    setGuardando(true)
    try {
      await accion()
      setAbierto(false)
      setNoTrabajados([])
      await onCambio()
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setGuardando(false)
    }
  }

  const mensaje = error && (
    <p role="alert" className="mt-2 text-base text-red-700 dark:text-red-400">
      {error}
    </p>
  )

  if (salida.cerrada)
    return (
      <div className="mt-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-lg font-medium text-green-700 dark:text-green-400">Cerrada ✓</span>
          <button type="button" disabled={guardando} onClick={() => void hacer(() => reabrirSalida(auth.client, salida.id))} className={boton}>
            Reabrir
          </button>
        </div>
        {mensaje}
      </div>
    )
  if (!sePuedeCerrar(salida)) return null
  if (!abierto)
    return (
      <button type="button" onClick={() => setAbierto(true)} className={`${botonPrincipal} mt-3`}>
        Cerrar salida
      </button>
    )

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-xl bg-neutral-100 p-3 dark:bg-neutral-900">
      <ResumenAlCerrar salidaId={salida.id} fecha={salida.fecha} />
      <p className="text-lg font-medium">¿Qué territorios se trabajaron?</p>
      <p className="text-base text-neutral-600 dark:text-neutral-400">Tocá los que no se hicieron para sacarlos. Si se hizo una parte, dejalo marcado.</p>
      <div className="flex flex-wrap gap-2">
        {salida.territorios.map((t) => {
          const hecho = !noTrabajados.includes(t.id)
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={hecho}
              aria-label={`Territorio ${t.numero}`}
              onClick={() => setNoTrabajados((ns) => (hecho ? [...ns, t.id] : ns.filter((x) => x !== t.id)))}
              className={hecho ? botonActivo : `${boton} line-through`}
            >
              {t.numero}
              {hecho && ' ✓'}
            </button>
          )
        })}
      </div>
      {noTrabajados.length === salida.territorios.length && <p className="text-base">No se trabajó ninguno: esta salida no va a quedar en el historial.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={guardando} onClick={() => void hacer(() => cerrarSalida(auth.client, salida.id, noTrabajados))} className={botonPrincipal}>
          {guardando ? 'Guardando…' : 'Guardar y cerrar'}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className={boton}>
          Cancelar
        </button>
      </div>
      {mensaje}
    </div>
  )
}
