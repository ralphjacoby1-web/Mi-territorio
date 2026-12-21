import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { MENU } from '../menu'
import { AvisosCambioLugar } from '../salidas/AvisosCambioLugar'

export function InicioPage() {
  const auth = useAuth()
  if (auth.estado !== 'con-sesion') return null
  const nombre = auth.perfil.nombre.split(' ')[0]

  return (
    <>
      <h1 className="mb-6 text-3xl font-bold">Hola, {nombre}</h1>
      {auth.perfil.rol === 'encargado' && <AvisosCambioLugar />}
      <nav aria-label="Menú principal">
        <ul className="grid gap-4 sm:grid-cols-2">
          {MENU[auth.perfil.rol].map((opcion) => (
            <li key={opcion.ruta}>
              <Link
                to={opcion.ruta}
                className="block h-full rounded-2xl border border-neutral-200 p-5 hover:border-neutral-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600"
              >
                <span className="block text-2xl font-semibold">{opcion.titulo}</span>
                <span className="mt-1 block text-lg text-neutral-600 dark:text-neutral-400">{opcion.descripcion}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}
