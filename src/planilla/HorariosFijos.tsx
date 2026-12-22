import { useState, type FormEvent } from 'react'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { Icono } from '../Iconos'
import { Lista } from '../Piezas'
import { boton, botonGrande, botonPeligro, botonPrincipal, campo, etiqueta } from '../salidas/estilos'
import { horaCorta, horaSinCero, textoDeError, type Grupo } from '../salidas/salidas'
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
    <p role="alert" className="text-lg text-peligro">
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
    <div className="flex max-w-3xl flex-col gap-5">
      <p className="px-1 text-base text-suave">
        Estos horarios se repiten todas las semanas. Lo que cambies acá vale para las semanas que armes de ahora en adelante; las que ya están armadas quedan
        igual.
      </p>
      {!edicion && aviso}
      {fijas.length === 0 && <p className="px-1 text-lg">Todavía no hay horarios fijos.</p>}
      {DIAS.map((nombre, i) => {
        const delDia = fijas.filter((f) => f.dia === i + 1)
        if (delDia.length === 0) return null
        return (
          <section key={nombre} aria-label={nombre}>
            <h2 className="mb-2 px-1 titulo-parte">{nombre}</h2>
            <Lista>
              {delDia.map((f) => (
                <li key={f.id} className="[--sangria:88px]">
                  <div className="renglon flex-wrap gap-y-1!">
                    <span className="w-[59px] shrink-0 text-[1.1875rem] font-semibold tracking-[-0.03em]">{horaSinCero(f.hora)}</span>
                    <p className="min-w-0 flex-1 basis-36 text-[1.0625rem] font-semibold compu:text-base">
                      {f.toda_congregacion
                        ? 'Toda la congregación'
                        : `${f.grupos.length === 1 ? 'Grupo' : 'Grupos'} ${
                            ordenarGrupos(f.grupos)
                              .map((g) => grupoCorto(g.nombre))
                              .join('-') || 'sin elegir'
                          }`}
                      {f.por_telefono && <span className="block text-base font-normal text-suave">Por teléfono</span>}
                    </p>
                    {borrando === f.id ? (
                      <div className="flex gap-2">
                        <button type="button" disabled={ocupado} className={botonPeligro} onClick={() => void hacer(() => borrarFija(auth.client, f.id))}>
                          Sí, borrar
                        </button>
                        <button type="button" className={boton} onClick={() => setBorrando(null)}>
                          No
                        </button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          aria-label="Cambiar"
                          title="Cambiar"
                          className="redondo-gris text-enlace!"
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
                          <Icono de="lapiz" className="size-[18px]" />
                        </button>
                        <button type="button" aria-label="Borrar" title="Borrar" className="redondo-gris text-peligro!" onClick={() => setBorrando(f.id)}>
                          <Icono de="borrar" className="size-[18px]" />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </Lista>
          </section>
        )
      })}
      <button type="button" className={botonGrande} onClick={() => setEdicion({ id: null, dia: 1, hora: '09:00', toda: false, telefono: false, grupos: [] })}>
        <Icono de="mas" className="size-5" grosor={2.8} />
        Agregar horario
      </button>
      {formulario}
    </div>
  )
}
