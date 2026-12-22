import { useState } from 'react'
import { Lista, Renglon, RenglonAccion } from '../Piezas'
import type { TerritorioPersonal } from '../salidas/salidas'
import type { Trabajo } from './historial'
import type { Historial } from './useHistorial'

const PRIMEROS = 4

type Fila = { fecha: string; trabajo: Trabajo } | { fecha: string; personal: TerritorioPersonal }

/** Cada vez que se trabajó un territorio (fecha, conductor y dónde se juntaron) y quién lo tuvo en forma personal. */
export function HistorialTerritorio({ historial, error }: { historial: Historial | null; error: boolean }) {
  const [todos, setTodos] = useState(false)
  const filas: Fila[] = historial
    ? [...historial.trabajos.map((trabajo) => ({ fecha: trabajo.fecha, trabajo })), ...historial.personales.map((personal) => ({ fecha: personal.fecha_entrega, personal }))].sort(
        (a, b) => b.fecha.localeCompare(a.fecha),
      )
    : []

  return (
    <section aria-label="Historial">
      <h3 className="mb-2 px-1 titulo-parte">Historial</h3>
      {error && <p className="px-1 text-base">No se pudo cargar el historial. Revisá la conexión.</p>}
      {!error && !historial && <p className="px-1 text-base">Cargando…</p>}
      {historial && filas.length === 0 && <p className="px-1 text-base text-suave">Todavía no se trabajó en ninguna salida.</p>}
      {filas.length > 0 && (
        <Lista>
          {(todos ? filas : filas.slice(0, PRIMEROS)).map((f) =>
            'trabajo' in f ? (
              <Renglon
                key={`salida-${f.trabajo.salida_id}`}
                icono="listo"
                color={f.trabajo.cerrada ? 'verde' : 'gris'}
                titulo={`${fechaCorta(f.fecha)}, ${f.trabajo.conductor}`}
                detalle={[f.trabajo.lugar, f.trabajo.toda_congregacion ? 'toda la congregación' : f.trabajo.grupos.join(', '), f.trabajo.cerrada ? '' : 'sin cerrar']
                  .filter(Boolean)
                  .join(', ')}
              />
            ) : (
              <Renglon
                key={`personal-${f.fecha}-${f.personal.fecha_devolucion}-${f.personal.publicador}`}
                icono="cuenta"
                color="rojo"
                titulo={`${fechaCorta(f.fecha)}, ${f.personal.publicador}`}
                detalle={`Personal, ${f.personal.fecha_devolucion ? `lo devolvió el ${fechaCorta(f.personal.fecha_devolucion)}` : 'lo tiene ahora'}`}
              />
            ),
          )}
          {filas.length > PRIMEROS && !todos && (
            <RenglonAccion icono="abajo" onClick={() => setTodos(true)}>
              Ver los {filas.length} registros
            </RenglonAccion>
          )}
        </Lista>
      )}
    </section>
  )
}

/** "16 de julio", con el año si no es este. */
function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', ...(a === new Date().getFullYear() ? {} : { year: 'numeric' }) })
}
