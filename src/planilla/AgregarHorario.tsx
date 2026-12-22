import { useState, type FormEvent } from 'react'
import { Dialogo } from '../Dialogo'
import { Icono } from '../Iconos'
import { boton, botonPrincipal, campo, etiqueta } from '../salidas/estilos'
import { textoDeError, type Grupo } from '../salidas/salidas'
import { PorTelefono } from './PorTelefono'
import { DIAS, type DatosFija } from './planilla'
import { SelectorGrupos } from './SelectorGrupos'

/** Suma un horario a un día. Queda para todas las semanas. */
export function AgregarHorario({
  dia,
  grupos,
  onGrupoNuevo,
  onAgregar,
}: {
  dia: number
  grupos: Grupo[]
  onGrupoNuevo: (g: Grupo) => void
  onAgregar: (h: DatosFija) => Promise<void>
}) {
  const [abierto, setAbierto] = useState(false)
  const [hora, setHora] = useState('')
  const [toda, setToda] = useState(false)
  const [elegidos, setElegidos] = useState<number[]>([])
  const [telefono, setTelefono] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  async function agregar(e: FormEvent) {
    e.preventDefault()
    if (!hora) return setError('Poné la hora.')
    if (!toda && elegidos.length === 0) return setError('Elegí los grupos, o toda la congregación.')
    setError('')
    setGuardando(true)
    try {
      await onAgregar({ id: null, dia, hora, toda, telefono, grupos: elegidos })
      setAbierto(false)
      setHora('')
      setToda(false)
      setElegidos([])
      setTelefono(false)
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <>
      <button type="button" aria-label={`Agregar un horario al ${DIAS[dia - 1].toLowerCase()}`} title="Agregar un horario" onClick={() => setAbierto(true)} className="grid size-11 shrink-0 place-items-center rounded-full text-suave hover:bg-relieve hover:text-texto compu:size-9">
        <Icono de="mas" className="size-[18px]" grosor={2.8} />
      </button>
      {abierto && (
        <Dialogo titulo={`Agregar un horario al ${DIAS[dia - 1].toLowerCase()}`} onCerrar={() => setAbierto(false)}>
          <form onSubmit={agregar} aria-label="Horario nuevo" className="flex flex-col gap-4">
            <label className={`${etiqueta} max-w-44`}>
              ¿A qué hora?
              <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={campo} />
            </label>
            <p className="text-lg font-medium">¿Quiénes van?</p>
            <SelectorGrupos
              grupos={grupos}
              toda={toda}
              elegidos={elegidos}
              onCambiar={(c) => {
                setToda(c.toda)
                setElegidos(c.grupos)
              }}
              onGrupoNuevo={onGrupoNuevo}
            />
            <PorTelefono activo={telefono} onCambiar={setTelefono} />
            <p className="text-base text-suave">Este horario queda para todas las semanas.</p>
            {error && (
              <p role="alert" className="text-base text-peligro">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={guardando} className={botonPrincipal}>
                Agregar horario
              </button>
              <button type="button" onClick={() => setAbierto(false)} className={boton}>
                Cancelar
              </button>
            </div>
          </form>
        </Dialogo>
      )}
    </>
  )
}
