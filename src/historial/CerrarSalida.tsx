import { useState } from 'react'
import { Dialogo } from '../Dialogo'
import { Accion, Lista, Mensaje, RenglonCasilla } from '../Piezas'
import { useAuth } from '../auth/auth-context'
import { ResumenAlCerrar } from '../avance/Resumen'
import { boton, botonPrincipal } from '../salidas/estilos'
import { textoDeError, type Salida } from '../salidas/salidas'
import { cerrarSalida, reabrirSalida, sePuedeCerrar } from './historial'

/** Al terminar la salida se marca qué territorios se trabajaron y quedan en el historial. */
export function CerrarSalida({ salida, principal, onCambio }: { salida: Salida; principal?: boolean; onCambio: () => Promise<void> | void }) {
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
    <Mensaje ok={false} className="w-full">
      {error}
    </Mensaje>
  )

  if (salida.cerrada)
    return (
      <>
        <Accion icono="deshacer" disabled={guardando} onClick={() => void hacer(() => reabrirSalida(auth.client, salida.id))}>
          Reabrir
        </Accion>
        {mensaje}
      </>
    )
  if (!sePuedeCerrar(salida)) return null
  return (
    <>
      <Accion icono="cerrar" principal={principal} onClick={() => setAbierto(true)} aria-label="Cerrar salida">
        Cerrar
      </Accion>
      {abierto && (
        <Dialogo titulo="¿Qué territorios se trabajaron?" onCerrar={() => setAbierto(false)}>
          <div className="flex flex-col gap-4">
            <ResumenAlCerrar salidaId={salida.id} fecha={salida.fecha} />
            <p className="text-base text-suave">Tocá los que no se hicieron para sacarlos. Si se hizo una parte, dejalo marcado.</p>
            <Lista>
              {salida.territorios.map((t) => {
                const hecho = !noTrabajados.includes(t.id)
                return (
                  <RenglonCasilla
                    key={t.id}
                    elegido={hecho}
                    aria-label={`Territorio ${t.numero}`}
                    titulo={`Territorio ${t.numero}`}
                    onClick={() => setNoTrabajados((ns) => (hecho ? [...ns, t.id] : ns.filter((x) => x !== t.id)))}
                  />
                )
              })}
            </Lista>
            {noTrabajados.length === salida.territorios.length && <p className="text-base">No se trabajó ninguno: esta salida no va a quedar en el historial.</p>}
            {mensaje}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={guardando} onClick={() => void hacer(() => cerrarSalida(auth.client, salida.id, noTrabajados))} className={`${botonPrincipal} flex-1`}>
                {guardando ? 'Guardando…' : 'Guardar y cerrar'}
              </button>
              <button type="button" onClick={() => setAbierto(false)} className={boton}>
                Cancelar
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </>
  )
}
