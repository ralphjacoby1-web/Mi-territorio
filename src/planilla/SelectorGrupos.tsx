import { useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { Icono } from '../Iconos'
import { boton, campo } from '../salidas/estilos'
import { crearGrupo, textoDeError, type Grupo } from '../salidas/salidas'
import { grupoCorto, ordenarGrupos } from './planilla'

const chico = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-[14px] px-3.5 text-base font-semibold'
const apagado = `${chico} bg-relieve hover:bg-(--relieve-fuerte)`
const prendido = `${chico} bg-primario text-sobre-primario`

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
        <button type="button" onClick={() => setNombre('')} className={`${apagado} text-enlace`}>
          <Icono de="mas" className="size-4" grosor={2.8} />
          Grupo nuevo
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
        <p role="alert" className="w-full text-base text-peligro">
          {error}
        </p>
      )}
    </div>
  )
}
