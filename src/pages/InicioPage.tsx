import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { Icono } from '../Iconos'
import { MENU, NOMBRE_ROL } from '../menu'
import { tarjeta } from '../salidas/estilos'

export function InicioPage() {
  const auth = useAuth()
  if (auth.estado !== 'con-sesion') return null
  const { perfil } = auth
  const nombre = perfil.nombre.split(' ')[0]

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Hola, {nombre}</h1>
      <p className="mt-1 mb-6 text-lg text-suave">
        {NOMBRE_ROL[perfil.rol]}
        {perfil.congregacion ? ` · ${perfil.congregacion.nombre}` : ''}
      </p>
      <ul aria-label="Pantallas" className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {MENU[perfil.rol].map((opcion) => (
          <li key={opcion.ruta}>
            <Link
              to={opcion.ruta}
              className={`${tarjeta} flex h-full items-start gap-4 outline-none hover:border-control focus-visible:ring-2 focus-visible:ring-primario sm:flex-col`}
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-relieve">
                <Icono de={opcion.ruta} />
              </span>
              <span>
                <span className="block text-xl font-semibold">{opcion.titulo}</span>
                <span className="mt-1 block text-lg leading-snug text-suave">{opcion.descripcion}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
