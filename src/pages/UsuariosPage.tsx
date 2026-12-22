import { useCallback, useEffect, useState } from 'react'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { Icono } from '../Iconos'
import { Lista, Mensaje } from '../Piezas'
import { botonGrande, tarjeta } from '../salidas/estilos'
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
  }

  if (auth.estado !== 'con-sesion') return null
  const yo = auth.perfil.id
  const administrador = usuarios?.find((u) => u.id === yo)?.administrador ?? false
  const agregar = administrador ? 'Agregar usuario' : 'Agregar conductor'

  const seccion = (titulo: string, lista: Usuario[]) =>
    lista.length > 0 && (
      <section aria-label={titulo}>
        <h2 className="mb-2 px-1 titulo-parte">
          {titulo} <span className="font-medium text-suave">{lista.length}</span>
        </h2>
        <Lista>
          {lista.map((u) => (
            <TarjetaUsuario key={u.id} usuario={u} entraCon={entranCon[u.id]} soyYo={u.id === yo} administrador={administrador} onCambio={actualizar} onContrasena={mostrarAcceso} />
          ))}
        </Lista>
      </section>
    )

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <Mensaje ok={false} className="">
          No se pudieron cargar los usuarios. Revisá la conexión y volvé a entrar.
        </Mensaje>
      )}
      {!usuarios && !error && (
        <p role="status" className="px-1 text-lg">
          Cargando usuarios…
        </p>
      )}
      {sinActivar && (
        <p role="note" className={`${tarjeta} text-lg`}>
          Para agregar usuarios y cambiar contraseñas falta activar la función <strong>usuarios</strong> en Supabase. Los pasos están en el README del proyecto.
          Mientras tanto se puede editar y desactivar.
        </p>
      )}
      {acceso && <DatosDeAcceso key={acceso.usuario + acceso.contrasena} acceso={acceso} onCerrar={() => setAcceso(null)} />}
      {usuarios && (
        <>
          {seccion(
            'Activos',
            usuarios.filter((u) => u.activo),
          )}
          <div>
            <button type="button" onClick={() => setAgregando(true)} className={botonGrande}>
              <Icono de="mas" className="size-5" grosor={2.8} />
              {agregar}
            </button>
            {!administrador && <p className="mt-2 px-1 text-base text-suave">A los encargados los agrega y los cambia solo el administrador.</p>}
          </div>
          {agregando && (
            <Dialogo titulo={agregar} onCerrar={() => setAgregando(false)}>
              <FormularioUsuario
                administrador={administrador}
                usados={Object.values(entranCon)}
                onCancelar={() => setAgregando(false)}
                onCreado={async (a) => {
                  setAgregando(false)
                  mostrarAcceso(a)
                  await actualizar()
                }}
              />
            </Dialogo>
          )}
          {seccion(
            'Desactivados',
            usuarios.filter((u) => !u.activo),
          )}
        </>
      )}
    </div>
  )
}
