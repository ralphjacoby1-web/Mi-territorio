import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { ordenarGrupos } from '../planilla/planilla'
import { boton, botonPeligro, botonPrincipal, campo, etiqueta, tarjeta } from '../salidas/estilos'
import { borrarGrupo, cambiarNombreGrupo, cargarGrupos, crearGrupo, textoDeError, type Grupo } from '../salidas/salidas'
import { cargarUsuarios, editarUsuario, type Usuario } from '../usuarios/usuarios'

/** Lo que está abierto por encima: el nombre de un grupo (nuevo si no hay grupo) o la pregunta para borrarlo. */
type Abierto = { que: 'nombre'; grupo: Grupo | null } | { que: 'borrar'; grupo: Grupo }

/** Panel del encargado: los grupos de la congregación y a cuál pertenece cada conductor. */
export function CongregacionPage() {
  const auth = useAuth()
  const { client } = auth
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [personas, setPersonas] = useState<Usuario[] | null>(null)
  const [errorCarga, setErrorCarga] = useState(false)
  const [error, setError] = useState('')
  const [moviendo, setMoviendo] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<Abierto | null>(null)

  const actualizar = useCallback(async () => {
    try {
      const [g, u] = await Promise.all([cargarGrupos(client), cargarUsuarios(client)])
      setGrupos(ordenarGrupos(g))
      setPersonas(u.filter((p) => p.activo))
      setErrorCarga(false)
    } catch {
      setErrorCarga(true)
    }
  }, [client])

  useEffect(() => {
    const empezar = async () => actualizar()
    void empezar()
  }, [actualizar])

  async function mover(persona: Usuario, grupo_id: number | null) {
    setError('')
    setMoviendo(persona.id)
    try {
      await editarUsuario(client, persona.id, { grupo_id })
      await actualizar()
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setMoviendo(null)
    }
  }

  async function cerrarYActualizar() {
    setAbierto(null)
    await actualizar()
  }

  if (auth.estado !== 'con-sesion') return null

  const lista = (gente: Usuario[], vacio: string) =>
    gente.length === 0 ? (
      <p className="mt-2 text-lg text-suave">{vacio}</p>
    ) : (
      <ul className="mt-2 divide-y divide-borde">
        {gente.map((p) => (
          <li key={p.id} aria-label={p.nombre} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="min-w-0 flex-1 basis-44 text-lg break-words">
              {p.nombre}
              {p.rol === 'encargado' && <span className="text-suave"> · encargado</span>}
            </span>
            {grupos.length > 0 && (
              <select
                aria-label={`Grupo de ${p.nombre}`}
                value={p.grupo_id ?? ''}
                disabled={moviendo !== null}
                onChange={(e) => void mover(p, e.target.value ? Number(e.target.value) : null)}
                className={`${campo} max-w-full sm:w-48!`}
              >
                <option value="">Sin grupo</option>
                {grupos.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nombre}
                  </option>
                ))}
              </select>
            )}
          </li>
        ))}
      </ul>
    )

  const sinGrupo = personas?.filter((p) => p.grupo_id === null) ?? []

  return (
    <>
      {errorCarga && (
        <p role="alert" className="mb-3 text-lg text-red-700 dark:text-red-400">
          No se pudieron cargar los grupos. Revisá la conexión y volvé a entrar.
        </p>
      )}
      {!personas && !errorCarga && (
        <p role="status" className="text-xl">
          Cargando la congregación…
        </p>
      )}
      {personas && (
        <>
          {auth.perfil.congregacion && <h2 className="font-titulo text-2xl leading-tight font-medium tracking-tight">{auth.perfil.congregacion.nombre}</h2>}
          <p className="mb-4 text-lg text-suave">
            {contar(grupos.length, 'grupo', 'grupos')} · {contar(personas.length, 'persona', 'personas')} con usuario
          </p>
          <button type="button" onClick={() => setAbierto({ que: 'nombre', grupo: null })} className={`${botonPrincipal} mb-6`}>
            Agregar grupo
          </button>
          {error && (
            <p role="alert" className="mb-3 text-lg text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-3">
            {grupos.map((g) => {
              const gente = personas.filter((p) => p.grupo_id === g.id)
              return (
                <section key={g.id} aria-label={g.nombre} className={tarjeta}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 flex-1 basis-40 font-titulo text-2xl leading-tight font-medium tracking-tight break-words">
                      {g.nombre} <span className="font-normal text-suave">({gente.length})</span>
                    </h3>
                    <button type="button" aria-label={`Cambiar el nombre de ${g.nombre}`} onClick={() => setAbierto({ que: 'nombre', grupo: g })} className={boton}>
                      Cambiar nombre
                    </button>
                    <button type="button" aria-label={`Borrar ${g.nombre}`} onClick={() => setAbierto({ que: 'borrar', grupo: g })} className={boton}>
                      Borrar
                    </button>
                  </div>
                  {lista(gente, 'Todavía no tiene conductores.')}
                </section>
              )
            })}
            {sinGrupo.length > 0 && (
              <section aria-label="Sin grupo" className={tarjeta}>
                <h3 className="font-titulo text-2xl leading-tight font-medium tracking-tight">
                  Sin grupo <span className="font-normal text-suave">({sinGrupo.length})</span>
                </h3>
                {grupos.length === 0 && <p className="mt-1 text-lg text-suave">Agregá los grupos y después elegí el de cada uno.</p>}
                {lista(sinGrupo, '')}
              </section>
            )}
          </div>
        </>
      )}
      {abierto?.que === 'nombre' && <NombreGrupo grupo={abierto.grupo} onCerrar={() => setAbierto(null)} onListo={cerrarYActualizar} />}
      {abierto?.que === 'borrar' && <BorrarGrupo grupo={abierto.grupo} onCerrar={() => setAbierto(null)} onListo={cerrarYActualizar} />}
    </>
  )
}

const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

type PropsVentana = { onCerrar: () => void; onListo: () => Promise<void> }

function NombreGrupo({ grupo, onCerrar, onListo }: PropsVentana & { grupo: Grupo | null }) {
  const { client } = useAuth()
  const [nombre, setNombre] = useState(grupo?.nombre ?? '')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!nombre.trim()) return setError('Escribí un nombre para el grupo.')
    setError('')
    setOcupado(true)
    try {
      if (grupo) await cambiarNombreGrupo(client, grupo.id, nombre)
      else await crearGrupo(client, nombre)
      await onListo()
    } catch (err) {
      setError(textoDeError(err))
      setOcupado(false)
    }
  }

  return (
    <Dialogo titulo={grupo ? `Cambiar el nombre de ${grupo.nombre}` : 'Agregar grupo'} ancho="chico" onCerrar={onCerrar}>
      <form onSubmit={(e) => void guardar(e)} className="flex flex-col gap-4">
        <label className={etiqueta}>
          Nombre del grupo
          <input required maxLength={60} autoComplete="off" placeholder="Ej.: Grupo 1" value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
        </label>
        {error && (
          <p role="alert" className="text-lg text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={ocupado} className={botonPrincipal}>
            Guardar
          </button>
          <button type="button" disabled={ocupado} onClick={onCerrar} className={boton}>
            Cancelar
          </button>
        </div>
      </form>
    </Dialogo>
  )
}

function BorrarGrupo({ grupo, onCerrar, onListo }: PropsVentana & { grupo: Grupo }) {
  const { client } = useAuth()
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function borrar() {
    setError('')
    setOcupado(true)
    try {
      await borrarGrupo(client, grupo.id)
      await onListo()
    } catch (err) {
      setError(textoDeError(err))
      setOcupado(false)
    }
  }

  return (
    <Dialogo titulo={`¿Borrar ${grupo.nombre}?`} confirmar ancho="chico" onCerrar={onCerrar}>
      <div className="flex flex-col gap-4">
        <p className="text-lg">Sus conductores quedan sin grupo. No se borra ningún usuario.</p>
        {error && (
          <p role="alert" className="text-lg text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={ocupado} onClick={() => void borrar()} className={botonPeligro}>
            Sí, borrar
          </button>
          <button type="button" disabled={ocupado} onClick={onCerrar} className={boton}>
            Cancelar
          </button>
        </div>
      </div>
    </Dialogo>
  )
}
