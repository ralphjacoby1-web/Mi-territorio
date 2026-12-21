import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { Campanita } from '../avisos/Campanita'
import { EnviarPendientes } from '../avance/EnviarPendientes'
import { BotonTema } from '../BotonTema'
import { NOMBRE_ROL } from '../menu'
import type { Rol } from '../auth/perfil'

/** Deja pasar solo si hay sesión (y, si se pide, solo a ciertos roles). */
export function RutaProtegida({ roles, ancha = false }: { roles?: Rol[]; /** Usa todo el ancho (para el mapa). */ ancha?: boolean }) {
  const auth = useAuth()

  if (auth.estado === 'cargando') return <Cargando />
  if (auth.estado === 'sin-sesion') return <Navigate to="/login" replace />
  if (roles && !roles.includes(auth.perfil.rol)) return <Navigate to="/" replace />

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-50">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-neutral-200 px-5 py-4 dark:border-neutral-800">
        <div>
          <p className="text-xl font-semibold">{auth.perfil.nombre}</p>
          <p className="text-base text-neutral-600 dark:text-neutral-400">
            {NOMBRE_ROL[auth.perfil.rol]}
            {auth.perfil.congregacion ? ` · ${auth.perfil.congregacion.nombre}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {auth.perfil.rol === 'encargado' && <Campanita />}
          <BotonTema />
          <button
            type="button"
            onClick={() => void auth.cerrarSesion()}
            className="shrink-0 whitespace-nowrap rounded-full border border-neutral-300 px-5 py-3 text-lg font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
          >
            Cerrar sesión
          </button>
        </div>
      </header>
      <main className={ancha ? 'px-3 py-4 sm:px-5' : 'mx-auto max-w-3xl px-5 py-6'}>
        <EnviarPendientes />
        <Outlet />
      </main>
    </div>
  )
}

export function Cargando() {
  return (
    <div
      role="status"
      className="flex min-h-screen items-center justify-center bg-white text-xl text-neutral-600 dark:bg-neutral-950 dark:text-neutral-400"
    >
      Cargando…
    </div>
  )
}
