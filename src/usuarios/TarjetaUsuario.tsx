import { useState, type FormEvent } from 'react'
import { Dialogo } from '../Dialogo'
import { Icono } from '../Iconos'
import { Accion, Acciones, Circulo, Mensaje } from '../Piezas'
import { useAuth } from '../auth/auth-context'
import { NOMBRE_ROL } from '../menu'
import { boton, botonPeligro, botonPrincipal, campo, etiqueta } from '../salidas/estilos'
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
  /** Si se ven los botones. */
  const [desplegado, setDesplegado] = useState(false)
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
    <Mensaje ok={false} className="">
      {error}
    </Mensaje>
  )

  const quien = (
    <>
      <Circulo color={!usuario.activo ? 'gris' : usuario.rol === 'encargado' ? 'azul' : 'verde'}>{iniciales(usuario.nombre)}</Circulo>
      <span className="min-w-0 flex-1">
        <span className="block text-[1.0625rem] leading-snug font-semibold break-words compu:text-base">
          <span>{usuario.nombre}</span>
          {soyYo && <span className="font-medium text-suave"> (vos)</span>}
        </span>
        <span className="block text-base leading-snug break-words text-suave">
          {NOMBRE_ROL[usuario.rol]}
          {usuario.administrador && ', administrador'}
          {entraCon && `, entra como ${entraCon}`}
        </span>
      </span>
    </>
  )

  return (
    <li aria-label={usuario.nombre} className="[--sangria:67px]">
      {puedo ? (
        <button type="button" aria-label={`Ver a ${usuario.nombre}`} aria-expanded={desplegado} onClick={() => setDesplegado((d) => !d)} className="renglon">
          {quien}
          <Icono de="sigue" className={`size-[18px] text-suave opacity-60 transition-transform ${desplegado ? 'rotate-90' : ''}`} grosor={2.6} />
        </button>
      ) : (
        <div className="renglon">{quien}</div>
      )}
      {desplegado && (
        <Acciones className="px-3.5 pb-3.5">
          {usuario.activo ? (
            <>
              <Accion icono="lapiz" onClick={() => abrir('editar')}>
                Editar
              </Accion>
              <Accion icono="llave" onClick={() => abrir('contrasena')} aria-label="Cambiar contraseña">
                Contraseña
              </Accion>
              {!soyYo && (
                <Accion icono="cruz" peligro onClick={() => abrir('desactivar')}>
                  Desactivar
                </Accion>
              )}
            </>
          ) : (
            <Accion icono="deshacer" disabled={ocupado} onClick={() => void cambiar({ activo: true })}>
              Volver a activar
            </Accion>
          )}
        </Acciones>
      )}
      {!abierto && aviso && <div className="px-3.5 pb-3">{aviso}</div>}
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
    </li>
  )
}

/** "Juan Pérez" es JP. */
function iniciales(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/)
  return [palabras[0], palabras.length > 1 ? palabras[palabras.length - 1] : ''].map((p) => p.charAt(0).toUpperCase()).join('')
}
