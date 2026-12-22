import { useState } from 'react'
import { horaCorta, type TerritorioPersonal } from '../salidas/salidas'
import type { Trabajo } from './historial'
import type { Historial } from './useHistorial'

const PRIMEROS = 5

type Renglon = { fecha: string; trabajo: Trabajo } | { fecha: string; personal: TerritorioPersonal }

/** Cada vez que se trabajó un territorio (fecha, salida y conductor) y quién lo tuvo en forma personal. */
export function HistorialTerritorio({ historial, error }: { historial: Historial | null; error: boolean }) {
  const [todos, setTodos] = useState(false)
  const renglones: Renglon[] = historial
    ? [...historial.trabajos.map((trabajo) => ({ fecha: trabajo.fecha, trabajo })), ...historial.personales.map((personal) => ({ fecha: personal.fecha_entrega, personal }))].sort(
        (a, b) => b.fecha.localeCompare(a.fecha),
      )
    : []

  return (
    <section aria-label="Historial">
      <h3 className="mb-2 text-lg font-medium">Historial</h3>
      {error && <p className="text-base">No se pudo cargar el historial. Revisá la conexión.</p>}
      {!error && !historial && <p className="text-base">Cargando…</p>}
      {historial && renglones.length === 0 && <p className="text-base text-suave">Todavía no se trabajó en ninguna salida.</p>}
      {renglones.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {(todos ? renglones : renglones.slice(0, PRIMEROS)).map((r) =>
            'trabajo' in r ? (
              <li key={`salida-${r.trabajo.salida_id}`} className="text-base leading-snug">
                <span className="font-medium">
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
              <li key={`personal-${r.fecha}-${r.personal.fecha_devolucion}-${r.personal.publicador}`} className="text-base leading-snug">
                <span className="font-medium">{fechaCorta(r.fecha)}</span> · {r.personal.publicador}
                <span className="block text-suave">
                  Personal · {r.personal.fecha_devolucion ? `lo devolvió el ${fechaCorta(r.personal.fecha_devolucion)}` : 'lo tiene ahora'}
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      {renglones.length > PRIMEROS && !todos && (
        <button type="button" onClick={() => setTodos(true)} className="mt-2 min-h-11 text-base underline underline-offset-4">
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
