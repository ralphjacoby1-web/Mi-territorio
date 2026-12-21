import { useEffect, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { horaCorta } from '../salidas/salidas'
import { cargarHistorial, type Trabajo } from './historial'

const PRIMEROS = 5

/** Cada vez que se trabajó un territorio: fecha, salida y conductor. */
export function HistorialTerritorio({ territorioId }: { territorioId: number }) {
  const { client } = useAuth()
  const [trabajos, setTrabajos] = useState<Trabajo[] | null>(null)
  const [error, setError] = useState(false)
  const [todos, setTodos] = useState(false)

  useEffect(() => {
    let vigente = true
    cargarHistorial(client, territorioId).then(
      (t) => vigente && setTrabajos(t),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client, territorioId])

  return (
    <section aria-label="Historial" className="mt-3 border-t border-neutral-200 pt-3 dark:border-neutral-700">
      <h3 className="text-lg font-bold">Historial</h3>
      {error && <p className="text-base">No se pudo cargar el historial. Revisá la conexión.</p>}
      {!error && !trabajos && <p className="text-base">Cargando…</p>}
      {trabajos?.length === 0 && <p className="text-base">Todavía no se trabajó en ninguna salida.</p>}
      {trabajos && trabajos.length > 0 && (
        <ul className="flex flex-col gap-2">
          {(todos ? trabajos : trabajos.slice(0, PRIMEROS)).map((t) => (
            <li key={t.salida_id} className="text-base">
              <span className="font-semibold">
                {fechaCorta(t.fecha)}, {horaCorta(t.hora)}
              </span>{' '}
              · {t.conductor}
              <span className="block text-neutral-600 dark:text-neutral-400">
                {[t.lugar, t.toda_congregacion ? 'Toda la congregación' : t.grupos.join(', '), t.cerrada ? '' : 'sin cerrar'].filter(Boolean).join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {trabajos && trabajos.length > PRIMEROS && !todos && (
        <button type="button" onClick={() => setTodos(true)} className="mt-2 min-h-11 text-base underline">
          Ver las {trabajos.length} veces
        </button>
      )}
    </section>
  )
}

function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}
