import type { SupabaseClient } from '@supabase/supabase-js'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { MENU } from './menu'
import { FaltaConfigurar } from './pages/FaltaConfigurar'
import { InicioPage } from './pages/InicioPage'
import { LoginPage } from './pages/LoginPage'
import { ProximamentePage } from './pages/ProximamentePage'
import { RutaProtegida } from './pages/RutaProtegida'
import type { Rol } from './auth/perfil'

/** Cada pantalla del menú, con los roles que la pueden abrir. */
const pantallas = (() => {
  const porRuta = new Map<string, { opcion: (typeof MENU)[Rol][number]; roles: Rol[] }>()
  for (const rol of Object.keys(MENU) as Rol[]) {
    for (const opcion of MENU[rol]) {
      const actual = porRuta.get(opcion.ruta)
      if (actual) actual.roles.push(rol)
      else porRuta.set(opcion.ruta, { opcion, roles: [rol] })
    }
  }
  return [...porRuta.values()]
})()

export function Rutas() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RutaProtegida />}>
        <Route index element={<InicioPage />} />
      </Route>
      {pantallas.map(({ opcion, roles }) => (
        <Route key={opcion.ruta} element={<RutaProtegida roles={roles} />}>
          <Route path={opcion.ruta} element={<ProximamentePage opcion={opcion} />} />
        </Route>
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App({ client }: { client: SupabaseClient | null }) {
  if (!client) return <FaltaConfigurar />
  return (
    <AuthProvider client={client}>
      <BrowserRouter>
        <Rutas />
      </BrowserRouter>
    </AuthProvider>
  )
}
