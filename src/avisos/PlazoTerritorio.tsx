import { useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { textoDeError } from '../salidas/salidas'
import { cambiarPlazo } from './avisos'

const MESES = [1, 2, 3, 4, 5, 6, 8, 10, 12]

/** Para el encargado: después de cuánto tiempo sin trabajarse avisa por este territorio. */
export function PlazoTerritorio({ territorioId, dias, onCambio }: { territorioId: number; dias: number; onCambio: (dias: number) => void }) {
  const { client } = useAuth()
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const enMeses = dias % 30 === 0 && MESES.includes(dias / 30)

  async function cambiar(nuevo: number) {
    setError('')
    setGuardando(true)
    try {
      await cambiarPlazo(client, territorioId, nuevo)
      onCambio(nuevo)
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div>
      <label className="flex flex-wrap items-center gap-2 text-base">
        Avisar si pasa sin trabajarse
        <select
          value={dias}
          disabled={guardando}
          onChange={(e) => void cambiar(Number(e.target.value))}
          className="min-h-11 rounded-xl border border-neutral-300 bg-white px-2 text-base dark:border-neutral-700 dark:bg-neutral-900"
        >
          {!enMeses && <option value={dias}>{dias} días</option>}
          {MESES.map((m) => (
            <option key={m} value={m * 30}>
              {m} {m === 1 ? 'mes' : 'meses'}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="mt-1 text-base text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
