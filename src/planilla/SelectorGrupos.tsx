import { useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { boton, campo } from '../salidas/estilos'
import { crearGrupo, textoDeError, type Grupo } from '../salidas/salidas'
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
  onGrupoNuevo,
}: {
  grupos: Grupo[]
  toda: boolean
  elegidos: number[]
  onCambiar: (cambio: { toda: boolean; grupos: number[] }) => void
  onGrupoNuevo: (g: Grupo) => void
}) {
  const { client } = useAuth()
  const [nombre, setNombre] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  async function agregar() {
    if (!nombre?.trim() || guardando) return
    setError('')
    setGuardando(true)
    try {
      const g = await crearGrupo(client, nombre)
      onGrupoNuevo(g)
      onCambiar({ toda: false, grupos: toda ? [g.id] : [...elegidos, g.id] })
      setNombre(null)
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setGuardando(false)
    }
  }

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
      {nombre === null ? (
        <button type="button" onClick={() => setNombre('')} className={`${apagado} border-dashed`}>
          + Grupo nuevo
        </button>
      ) : (
        <div className="flex w-full flex-wrap gap-2">
          <input
            aria-label="Nombre del grupo nuevo"
            placeholder="Ej.: Grupo 1"
            autoFocus
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              // Está adentro del formulario del horario: que Enter no lo mande.
              e.preventDefault()
              void agregar()
            }}
            className={`${campo} min-w-0 grow basis-60`}
          />
          <button type="button" onClick={() => void agregar()} disabled={!nombre.trim() || guardando} className={boton}>
            Agregar grupo
          </button>
          <button
            type="button"
            onClick={() => {
              setNombre(null)
              setError('')
            }}
            className={boton}
          >
            Cancelar
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="w-full text-base text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  )
}
