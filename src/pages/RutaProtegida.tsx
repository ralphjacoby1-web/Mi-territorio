import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import type { Rol } from '../auth/perfil'
import { EnviarPendientes } from '../avance/EnviarPendientes'
import { MenuFlotante } from '../MenuFlotante'
import { MapaPage } from './MapaPage'

/** Con sesión, el mapa está siempre de fondo y cada pantalla se abre como una ventana encima. */
export function RutaProtegida() {
  const auth = useAuth()
  const { pathname } = useLocation()

  if (auth.estado === 'cargando') return <Cargando />
  if (auth.estado === 'sin-sesion') return <Navigate to="/login" replace />

  return (
    <div className="app fixed inset-0 overflow-hidden">
      <EnviarPendientes />
      <main>
        <MapaPage alFrente={pathname === '/'} />
        <Outlet />
      </main>
      <MenuFlotante perfil={auth.perfil} />
    </div>
  )
}

/** Deja pasar solo a ciertos roles; a los demás los manda al mapa. */
export function SoloRoles({ roles, children }: { roles: Rol[]; children: ReactNode }) {
  const auth = useAuth()
  if (auth.estado !== 'con-sesion') return null
  return roles.includes(auth.perfil.rol) ? children : <Navigate to="/" replace />
}

export function Cargando() {
  return (
    <div
      role="status"
      className="app flex min-h-screen items-center justify-center text-xl"
    >
      Cargando…
    </div>
  )
}
