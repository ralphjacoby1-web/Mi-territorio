import { Navigate, Outlet } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { EnviarPendientes } from '../avance/EnviarPendientes'
import { MenuFlotante } from '../MenuFlotante'
import type { Rol } from '../auth/perfil'

/** angosta: para leer; ancha: listas con un mapa al lado; entera: el mapa ocupa toda la pantalla. */
export type Medida = 'angosta' | 'ancha' | 'entera'

/** El lugar del menú flotante queda libre: abajo en el celular, a la izquierda en la compu. */
const MARGENES = 'px-4 pt-6 pb-[calc(var(--menu-abajo)+24px)] compu:pr-6 compu:pl-[calc(var(--menu-costado)+20px)]'
const CLASES: Record<Medida, string> = {
  angosta: `${MARGENES} mx-auto max-w-5xl`,
  ancha: MARGENES,
  entera: '',
}

/** Deja pasar solo si hay sesión (y, si se pide, solo a ciertos roles). */
export function RutaProtegida({ roles, medida = 'angosta' }: { roles?: Rol[]; medida?: Medida }) {
  const auth = useAuth()

  if (auth.estado === 'cargando') return <Cargando />
  if (auth.estado === 'sin-sesion') return <Navigate to="/login" replace />
  if (roles && !roles.includes(auth.perfil.rol)) return <Navigate to="/" replace />

  return (
    <div className="app min-h-screen">
      <main className={CLASES[medida]}>
        <EnviarPendientes />
        <Outlet />
      </main>
      <MenuFlotante perfil={auth.perfil} />
    </div>
  )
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
