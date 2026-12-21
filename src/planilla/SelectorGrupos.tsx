import type { Grupo } from '../salidas/salidas'
import { grupoCorto, ordenarGrupos } from './planilla'

const chico = 'min-h-11 min-w-11 rounded-full border px-3 text-base font-medium'
const apagado = `${chico} border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900`
const prendido = `${chico} border-violet-700 bg-violet-700 text-white`

/** Toda la congregación, o los grupos que se toquen. */
export function SelectorGrupos({
  grupos,
  toda,
  elegidos,
  onCambiar,
}: {
  grupos: Grupo[]
  toda: boolean
  elegidos: number[]
  onCambiar: (cambio: { toda: boolean; grupos: number[] }) => void
}) {
  return (
    <div role="group" aria-label="Grupos" className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={toda} onClick={() => onCambiar({ toda: !toda, grupos: [] })} className={toda ? prendido : apagado}>
        Toda la congregación
      </button>
      {ordenarGrupos(grupos).map((g) => {
        const activo = !toda && elegidos.includes(g.id)
        return (
          <button
            key={g.id}
            type="button"
            aria-label={g.nombre}
            aria-pressed={activo}
            onClick={() =>
              onCambiar({ toda: false, grupos: activo ? elegidos.filter((x) => x !== g.id) : toda ? [g.id] : [...elegidos, g.id] })
            }
            className={activo ? prendido : apagado}
          >
            {grupoCorto(g.nombre)}
          </button>
        )
      })}
    </div>
  )
}
