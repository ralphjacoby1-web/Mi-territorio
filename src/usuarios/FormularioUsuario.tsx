import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import type { Rol } from '../auth/perfil'
import { boton, botonPrincipal, campo, etiqueta } from '../salidas/estilos'
import { textoDeError } from '../salidas/salidas'
import { CampoContrasena } from './CampoContrasena'
import type { Acceso } from './DatosDeAcceso'
import { SelectorRol } from './SelectorRol'
import { crearUsuario, generarContrasena, sugerirUsuario } from './usuarios'

type Props = {
  /** Los nombres de usuario que ya existen, para no sugerir uno repetido. */
  usados: string[]
  /** Solo el administrador puede crear encargados. */
  administrador: boolean
  onCreado: (acceso: Acceso) => Promise<void>
  onCancelar: () => void
}

/** Alta de un usuario. El nombre de usuario se arma solo con el nombre, y se puede cambiar. */
export function FormularioUsuario({ usados, administrador, onCreado, onCancelar }: Props) {
  const { client } = useAuth()
  const [nombre, setNombre] = useState('')
  const [escrito, setEscrito] = useState<string | null>(null)
  const [rol, setRol] = useState<Rol>('conductor')
  const [contrasena, setContrasena] = useState(generarContrasena)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const usuario = escrito ?? sugerirUsuario(nombre, usados)

  async function crear(e: FormEvent) {
    e.preventDefault()
    setError('')
    setOcupado(true)
    try {
      const creado = await crearUsuario(client, { nombre: nombre.trim(), usuario, rol, contrasena })
      await onCreado({ nombre: nombre.trim(), usuario: creado.usuario, contrasena, nuevo: true })
    } catch (err) {
      setError(textoDeError(err))
      setOcupado(false)
    }
  }

  return (
    <form onSubmit={(e) => void crear(e)} aria-label={administrador ? 'Agregar usuario' : 'Agregar conductor'} className="flex flex-col gap-4">
      <label className={etiqueta}>
        Nombre y apellido
        <input required maxLength={120} autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
      </label>
      <label className={etiqueta}>
        Usuario para entrar
        <input
          required
          maxLength={60}
          pattern="[a-zA-Z0-9._\-]+"
          title="Letras sin acento, números, punto, guion y guion bajo"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={usuario}
          onChange={(e) => setEscrito(e.target.value.toLowerCase())}
          className={campo}
        />
      </label>
      {administrador && <SelectorRol valor={rol} onCambio={setRol} />}
      <CampoContrasena valor={contrasena} onCambio={setContrasena} />
      {error && (
        <p role="alert" className="text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={ocupado} className={botonPrincipal}>
          {ocupado ? 'Creando…' : administrador ? 'Crear usuario' : 'Crear conductor'}
        </button>
        <button type="button" disabled={ocupado} onClick={onCancelar} className={boton}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
