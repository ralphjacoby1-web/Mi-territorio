import { useState, type FormEvent } from 'react'
import { Dialogo } from '../Dialogo'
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
  /** El administrador también maneja a los encargados; un encargado, solo a los conductores. */
  administrador: boolean
  onCambio: () => Promise<void>
  onContrasena: (acceso: Acceso) => void
}

export function TarjetaUsuario({ usuario, entraCon, soyYo, administrador, onCambio, onContrasena }: Props) {
  const { client } = useAuth()
  const [abierto, setAbierto] = useState<'editar' | 'contrasena' | 'desactivar' | null>(null)
  const [nombre, setNombre] = useState(usuario.nombre)
  const [rol, setRol] = useState(usuario.rol)
  const [contrasena, setContrasena] = useState('')
  const [salidas, setSalidas] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const puedo = administrador || soyYo || usuario.rol === 'conductor'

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

  const cambiar = (cambios: Partial<Omit<Usuario, 'id' | 'administrador'>>) =>
    hacer(async () => {
      await editarUsuario(client, usuario.id, cambios)
      await onCambio()
    })

  function guardar(e: FormEvent) {
    e.preventDefault()
    if (!nombre.trim()) return setError('Escribí el nombre.')
    void cambiar(soyYo || !administrador ? { nombre: nombre.trim() } : { nombre: nombre.trim(), rol })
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

  const aviso = error && (
    <p role="alert" className="mt-3 text-lg text-red-700 dark:text-red-400">
      {error}
    </p>
  )

  return (
    <li aria-label={usuario.nombre} className={tarjeta}>
      <p className="font-titulo text-2xl leading-tight font-medium tracking-tight break-words">
        {usuario.nombre} {soyYo && <span className="font-normal text-suave">(vos)</span>}
      </p>
      <p className="text-lg break-words text-suave">
        {NOMBRE_ROL[usuario.rol]}
        {usuario.administrador && ' · administrador'}
        {entraCon && ` · entra como ${entraCon}`}
      </p>
      {puedo && (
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
        <Dialogo titulo={`Editar a ${usuario.nombre}`} onCerrar={() => setAbierto(null)}>
          <form onSubmit={guardar} className="flex flex-col gap-4">
            <label className={etiqueta}>
              Nombre y apellido
              <input required maxLength={120} autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
            </label>
            {!soyYo && administrador && <SelectorRol valor={rol} onCambio={setRol} />}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={ocupado} className={botonPrincipal}>
                Guardar
              </button>
              {cancelar}
            </div>
            {aviso}
          </form>
        </Dialogo>
      )}
      {abierto === 'contrasena' && (
        <Dialogo titulo={`Contraseña nueva para ${usuario.nombre}`} onCerrar={() => setAbierto(null)}>
          <form onSubmit={guardarContrasena} className="flex flex-col gap-4">
            <CampoContrasena valor={contrasena} onCambio={setContrasena} />
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={ocupado} className={botonPrincipal}>
                Guardar contraseña
              </button>
              {cancelar}
            </div>
            {aviso}
          </form>
        </Dialogo>
      )}
      {abierto === 'desactivar' && (
        <Dialogo titulo={`¿Desactivar a ${usuario.nombre}?`} confirmar ancho="chico" onCerrar={() => setAbierto(null)}>
          <div className="flex flex-col gap-4">
            <p className="text-lg">
              No va a poder entrar más. Su historial queda guardado y lo podés volver a activar cuando quieras.
              {!!salidas && <strong> Tiene {salidas === 1 ? '1 salida' : `${salidas} salidas`} por hacer: acordate de poner a otro conductor.</strong>}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={ocupado} onClick={() => void cambiar({ activo: false })} className={botonPeligro}>
                Sí, desactivar
              </button>
              {cancelar}
            </div>
            {aviso}
          </div>
        </Dialogo>
      )}
      {!abierto && aviso}
    </li>
  )
}
