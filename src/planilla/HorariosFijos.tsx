import { useState, type FormEvent } from 'react'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { boton, botonPeligro, botonPrincipal, campo, etiqueta, tarjeta } from '../salidas/estilos'
import { horaCorta, textoDeError, type Grupo } from '../salidas/salidas'
import { borrarFija, DIAS, grupoCorto, guardarFija, ordenarGrupos, type SalidaFija } from './planilla'
import { SelectorGrupos } from './SelectorGrupos'

type Edicion = { id: number | null; dia: number; hora: string; toda: boolean; telefono: boolean; grupos: number[] }

/** Los días y horarios que se repiten todas las semanas. */
export function HorariosFijos({
  fijas,
  grupos,
  onGrupoNuevo,
  onCambio,
}: {
  fijas: SalidaFija[]
  grupos: Grupo[]
  onGrupoNuevo: (g: Grupo) => void
  onCambio: () => Promise<void>
}) {
  const auth = useAuth()
  const [edicion, setEdicion] = useState<Edicion | null>(null)
  const [borrando, setBorrando] = useState<number | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  async function hacer(accion: () => Promise<unknown>) {
    setError('')
    setOcupado(true)
    try {
      await accion()
      await onCambio()
      setEdicion(null)
      setBorrando(null)
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setOcupado(false)
    }
  }

  function guardar(e: FormEvent) {
    e.preventDefault()
    if (!edicion) return
    if (!edicion.toda && edicion.grupos.length === 0) return setError('Elegí los grupos, o toda la congregación.')
    void hacer(() => guardarFija(auth.client, edicion))
  }

  const aviso = error && (
    <p role="alert" className="text-lg text-red-700 dark:text-red-400">
      {error}
    </p>
  )

  const formulario = edicion && (
    <Dialogo titulo={edicion.id ? 'Cambiar el horario' : 'Horario nuevo'} onCerrar={() => setEdicion(null)}>
      <form onSubmit={guardar} aria-label={edicion.id ? 'Cambiar el horario' : 'Horario nuevo'} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <label className={etiqueta}>
            Día
            <select value={edicion.dia} onChange={(e) => setEdicion({ ...edicion, dia: Number(e.target.value) })} className={campo}>
              {DIAS.map((d, i) => (
                <option key={d} value={i + 1}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label className={etiqueta}>
            Hora
            <input type="time" required value={edicion.hora} onChange={(e) => setEdicion({ ...edicion, hora: e.target.value })} className={campo} />
          </label>
        </div>
        <SelectorGrupos
          grupos={grupos}
          toda={edicion.toda}
          elegidos={edicion.grupos}
          onCambiar={(c) => setEdicion((e) => e && { ...e, ...c })}
          onGrupoNuevo={onGrupoNuevo}
        />
        <label className="flex items-center gap-2 text-lg">
          <input type="checkbox" className="size-5" checked={edicion.telefono} onChange={(e) => setEdicion({ ...edicion, telefono: e.target.checked })} />
          Por teléfono (Zoom, sin territorio)
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={ocupado} className={botonPrincipal}>
            Guardar horario
          </button>
          <button type="button" onClick={() => setEdicion(null)} className={boton}>
            Cancelar
          </button>
        </div>
        {aviso}
      </form>
    </Dialogo>
  )

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-lg text-suave">
        Estos horarios se repiten todas las semanas. Lo que cambies acá vale para las semanas que armes de ahora en adelante; las que ya están armadas quedan
        igual.
      </p>
      {!edicion && aviso}
      {fijas.length === 0 && <p className="text-xl">Todavía no hay horarios fijos.</p>}
      {DIAS.map((nombre, i) => {
        const delDia = fijas.filter((f) => f.dia === i + 1)
        if (delDia.length === 0) return null
        return (
          <section key={nombre} aria-label={nombre}>
            <h2 className="mb-2 font-titulo text-2xl leading-tight font-medium tracking-tight">{nombre}</h2>
            <ul className="flex flex-col gap-2">
              {delDia.map((f) => (
                <li key={f.id}>
                  <div className={`${tarjeta} flex flex-wrap items-center justify-between gap-3`}>
                    <p className="text-lg">
                      <strong className="text-xl">{horaCorta(f.hora)}</strong>
                      {' · '}
                      {f.toda_congregacion
                        ? 'Toda la congregación'
                        : `${f.grupos.length === 1 ? 'Grupo' : 'Grupos'} ${
                            ordenarGrupos(f.grupos)
                              .map((g) => grupoCorto(g.nombre))
                              .join('-') || 'sin elegir'
                          }`}
                      {f.por_telefono && ' · Por teléfono'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {borrando === f.id ? (
                        <>
                          <button type="button" disabled={ocupado} className={botonPeligro} onClick={() => void hacer(() => borrarFija(auth.client, f.id))}>
                            Sí, borrar
                          </button>
                          <button type="button" className={boton} onClick={() => setBorrando(null)}>
                            No
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={boton}
                            onClick={() =>
                              setEdicion({
                                id: f.id,
                                dia: f.dia,
                                hora: horaCorta(f.hora),
                                toda: f.toda_congregacion,
                                telefono: f.por_telefono,
                                grupos: f.grupos.map((g) => g.id),
                              })
                            }
                          >
                            Cambiar
                          </button>
                          <button type="button" className={boton} onClick={() => setBorrando(f.id)}>
                            Borrar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      <button
        type="button"
        className={`${botonPrincipal} self-start`}
        onClick={() => setEdicion({ id: null, dia: 1, hora: '09:00', toda: false, telefono: false, grupos: [] })}
      >
        Agregar horario
      </button>
      {formulario}
    </div>
  )
}
