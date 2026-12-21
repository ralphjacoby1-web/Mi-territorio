import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { botonPrincipal, tarjeta } from '../salidas/estilos'
import { DatosDeAcceso, type Acceso } from '../usuarios/DatosDeAcceso'
import { FormularioUsuario } from '../usuarios/FormularioUsuario'
import { TarjetaUsuario } from '../usuarios/TarjetaUsuario'
import { cargarNombresDeUsuario, cargarUsuarios, FuncionSinActivar, type Usuario } from '../usuarios/usuarios'

/** Pantalla del encargado: quiénes pueden entrar a la app y con qué rol. */
export function UsuariosPage() {
  const auth = useAuth()
  const { client } = auth
  const [usuarios, setUsuarios] = useState<Usuario[] | null>(null)
  const [entranCon, setEntranCon] = useState<Record<string, string>>({})
  const [sinActivar, setSinActivar] = useState(false)
  const [error, setError] = useState(false)
  const [agregando, setAgregando] = useState(false)
  const [acceso, setAcceso] = useState<Acceso | null>(null)

  const actualizar = useCallback(async () => {
    try {
      const lista = await cargarUsuarios(client)
      setUsuarios(lista)
      setError(false)
    } catch {
      setError(true)
      return
    }
    // La lista se ve igual aunque la función no conteste.
    try {
      setEntranCon(await cargarNombresDeUsuario(client))
      setSinActivar(false)
    } catch (err) {
      setSinActivar(err instanceof FuncionSinActivar)
    }
  }, [client])

  useEffect(() => {
    const empezar = async () => actualizar()
    void empezar()
  }, [actualizar])

  function mostrarAcceso(a: Acceso) {
    setAcceso(a)
    window.scrollTo({ top: 0 })
  }

  if (auth.estado !== 'con-sesion') return null
  const yo = auth.perfil.id

  const seccion = (titulo: string, lista: Usuario[]) =>
    lista.length > 0 && (
      <section aria-label={titulo} className="mb-7">
        <h2 className="mb-2 text-2xl font-bold">
          {titulo} <span className="font-normal text-neutral-600 dark:text-neutral-400">({lista.length})</span>
        </h2>
        <ul className="flex flex-col gap-3">
          {lista.map((u) => (
            <TarjetaUsuario key={u.id} usuario={u} entraCon={entranCon[u.id]} soyYo={u.id === yo} onCambio={actualizar} onContrasena={mostrarAcceso} />
          ))}
        </ul>
      </section>
    )

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Usuarios</h1>
        <Link to="/" className="text-lg underline">
          Volver al inicio
        </Link>
      </div>
      {error && (
        <p role="alert" className="mb-3 text-lg text-red-700 dark:text-red-400">
          No se pudieron cargar los usuarios. Revisá la conexión y volvé a entrar.
        </p>
      )}
      {!usuarios && !error && (
        <p role="status" className="text-xl">
          Cargando usuarios…
        </p>
      )}
      {sinActivar && (
        <p role="note" className={`${tarjeta} mb-6 text-lg`}>
          Para agregar usuarios y cambiar contraseñas falta activar la función <strong>usuarios</strong> en Supabase. Los pasos están en el
          README del proyecto. Mientras tanto se puede editar y desactivar.
        </p>
      )}
      {acceso && <DatosDeAcceso key={acceso.usuario + acceso.contrasena} acceso={acceso} onCerrar={() => setAcceso(null)} />}
      {usuarios && (
        <>
          {agregando ? (
            <FormularioUsuario
              usados={Object.values(entranCon)}
              onCancelar={() => setAgregando(false)}
              onCreado={async (a) => {
                setAgregando(false)
                mostrarAcceso(a)
                await actualizar()
              }}
            />
          ) : (
            <button type="button" onClick={() => setAgregando(true)} className={`${botonPrincipal} mb-6`}>
              Agregar usuario
            </button>
          )}
          {seccion('Activos', usuarios.filter((u) => u.activo))}
          {seccion('Desactivados', usuarios.filter((u) => !u.activo))}
        </>
      )}
    </>
  )
}
