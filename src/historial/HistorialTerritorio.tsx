import { useEffect, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { cargarPersonales, horaCorta, type TerritorioPersonal } from '../salidas/salidas'
import { cargarHistorial, type Trabajo } from './historial'

const PRIMEROS = 5

type Renglon = { fecha: string; trabajo: Trabajo } | { fecha: string; personal: TerritorioPersonal }

/** Cada vez que se trabajó un territorio (fecha, salida y conductor) y quién lo tuvo en forma personal. */
export function HistorialTerritorio({ territorioId }: { territorioId: number }) {
  const { client } = useAuth()
  const [renglones, setRenglones] = useState<Renglon[] | null>(null)
  const [error, setError] = useState(false)
  const [todos, setTodos] = useState(false)

  useEffect(() => {
    let vigente = true
    Promise.all([cargarHistorial(client, territorioId), cargarPersonales(client, true)]).then(
      ([trabajos, personales]) => {
        if (!vigente) return
        const lista: Renglon[] = [
          ...trabajos.map((trabajo) => ({ fecha: trabajo.fecha, trabajo })),
          ...personales.filter((p) => p.territorio_id === territorioId).map((personal) => ({ fecha: personal.fecha_entrega, personal })),
        ]
        setRenglones(lista.sort((a, b) => b.fecha.localeCompare(a.fecha)))
      },
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client, territorioId])

  return (
    <section aria-label="Historial" className="mt-3 border-t border-borde pt-3">
      <h3 className="text-lg font-bold">Historial</h3>
      {error && <p className="text-base">No se pudo cargar el historial. Revisá la conexión.</p>}
      {!error && !renglones && <p className="text-base">Cargando…</p>}
      {renglones?.length === 0 && <p className="text-base">Todavía no se trabajó en ninguna salida.</p>}
      {renglones && renglones.length > 0 && (
        <ul className="flex flex-col gap-2">
          {(todos ? renglones : renglones.slice(0, PRIMEROS)).map((r) =>
            'trabajo' in r ? (
              <li key={`salida-${r.trabajo.salida_id}`} className="text-base">
                <span className="font-semibold">
                  {fechaCorta(r.fecha)}, {horaCorta(r.trabajo.hora)}
                </span>{' '}
                · {r.trabajo.conductor}
                <span className="block text-suave">
                  {[r.trabajo.lugar, r.trabajo.toda_congregacion ? 'Toda la congregación' : r.trabajo.grupos.join(', '), r.trabajo.cerrada ? '' : 'sin cerrar']
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ) : (
              <li key={`personal-${r.fecha}-${r.personal.fecha_devolucion}-${r.personal.publicador}`} className="text-base">
                <span className="font-semibold">{fechaCorta(r.fecha)}</span> · {r.personal.publicador}
                <span className="block text-suave">
                  Personal · {r.personal.fecha_devolucion ? `lo devolvió el ${fechaCorta(r.personal.fecha_devolucion)}` : 'lo tiene ahora'}
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      {renglones && renglones.length > PRIMEROS && !todos && (
        <button type="button" onClick={() => setTodos(true)} className="mt-2 min-h-11 text-base underline">
          Ver los {renglones.length} registros
        </button>
      )}
    </section>
  )
}

function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}
