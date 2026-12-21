import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import { NOMBRE_ROL } from '../menu'
import { boton, botonPeligro, botonPrincipal, campo, etiqueta, tarjeta } from '../salidas/estilos'
import { cargarSalidas, textoDeError } from '../salidas/salidas'
import { CampoContrasena } from './CampoContrasena'
import type { Acceso } from './DatosDeAcceso'
import { SelectorRol } from './SelectorRol'
import { cambiarContrasena, editarUsuario, generarContrasena, type Usuario } from './usuarios'

type Props = {
  usuario: Usuario
  /** Con qué usuario entra, si se pudo averiguar. */
  entraCon?: string
  /** Es quien está usando la app: no se puede desactivar ni sacarse el rol. */
  soyYo: boolean
  onCambio: () => Promise<void>
  onContrasena: (acceso: Acceso) => void
}

export function TarjetaUsuario({ usuario, entraCon, soyYo, onCambio, onContrasena }: Props) {
  const { client } = useAuth()
  const [abierto, setAbierto] = useState<'editar' | 'contrasena' | 'desactivar' | null>(null)
  const [nombre, setNombre] = useState(usuario.nombre)
  const [rol, setRol] = useState(usuario.rol)
  const [contrasena, setContrasena] = useState('')
  const [salidas, setSalidas] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  function abrir(cual: typeof abierto) {
    setError('')
    setNombre(usuario.nombre)
    setRol(usuario.rol)
    setContrasena(generarContrasena())
    setAbierto(cual)
    if (cual !== 'desactivar') return
    // Solo para avisar: si falla, se puede desactivar igual.
    setSalidas(null)
    cargarSalidas(client)
      .then((lista) => setSalidas(lista.filter((s) => s.conductor_id === usuario.id && !s.cerrada).length))
      .catch(() => {})
  }

  async function hacer(cambio: () => Promise<void>) {
    setError('')
    setOcupado(true)
    try {
      await cambio()
      setAbierto(null)
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setOcupado(false)
    }
  }

  const cambiar = (cambios: Partial<Omit<Usuario, 'id'>>) =>
    hacer(async () => {
      await editarUsuario(client, usuario.id, cambios)
      await onCambio()
    })

  function guardar(e: FormEvent) {
    e.preventDefault()
    if (!nombre.trim()) return setError('Escribí el nombre.')
    void cambiar(soyYo ? { nombre: nombre.trim() } : { nombre: nombre.trim(), rol })
  }

  function guardarContrasena(e: FormEvent) {
    e.preventDefault()
    void hacer(async () => {
      const { usuario: entra } = await cambiarContrasena(client, usuario.id, contrasena)
      onContrasena({ nombre: usuario.nombre, usuario: entra, contrasena, nuevo: false })
    })
  }

  const cancelar = (
    <button type="button" disabled={ocupado} onClick={() => setAbierto(null)} className={boton}>
      Cancelar
    </button>
  )

  return (
    <li aria-label={usuario.nombre} className={tarjeta}>
      <p className="text-xl font-semibold break-words">
        {usuario.nombre} {soyYo && <span className="font-normal text-neutral-600 dark:text-neutral-400">(vos)</span>}
      </p>
      <p className="text-lg break-words text-neutral-600 dark:text-neutral-400">
        {NOMBRE_ROL[usuario.rol]}
        {entraCon && ` · entra como ${entraCon}`}
      </p>
      {!abierto && (
        <div className="mt-3 flex flex-wrap gap-2">
          {usuario.activo ? (
            <>
              <button type="button" onClick={() => abrir('editar')} className={boton}>
                Editar
              </button>
              <button type="button" onClick={() => abrir('contrasena')} className={boton}>
                Cambiar contraseña
              </button>
              {!soyYo && (
                <button type="button" onClick={() => abrir('desactivar')} className={boton}>
                  Desactivar
                </button>
              )}
            </>
          ) : (
            <button type="button" disabled={ocupado} onClick={() => void cambiar({ activo: true })} className={boton}>
              Volver a activar
            </button>
          )}
        </div>
      )}
      {abierto === 'editar' && (
        <form onSubmit={guardar} className="mt-3 flex flex-col gap-3">
          <label className={etiqueta}>
            Nombre y apellido
            <input required maxLength={120} autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
          </label>
          {!soyYo && <SelectorRol valor={rol} onCambio={setRol} />}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={ocupado} className={botonPrincipal}>
              Guardar
            </button>
            {cancelar}
          </div>
        </form>
      )}
      {abierto === 'contrasena' && (
        <form onSubmit={guardarContrasena} className="mt-3 flex flex-col gap-3">
          <CampoContrasena valor={contrasena} onCambio={setContrasena} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={ocupado} className={botonPrincipal}>
              Guardar contraseña
            </button>
            {cancelar}
          </div>
        </form>
      )}
      {abierto === 'desactivar' && (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-lg">
            No va a poder entrar más. Su historial queda guardado y lo podés volver a activar cuando quieras.
            {!!salidas && (
              <strong>
                {' '}
                Tiene {salidas === 1 ? '1 salida' : `${salidas} salidas`} por hacer: acordate de poner a otro conductor.
              </strong>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={ocupado} onClick={() => void cambiar({ activo: false })} className={botonPeligro}>
              Sí, desactivar
            </button>
            {cancelar}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </li>
  )
}
