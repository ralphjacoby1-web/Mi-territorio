import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { MENU } from './menu'
import { AvisosPage } from './pages/AvisosPage'
import { CongregacionPage } from './pages/CongregacionPage'
import { AvancePage } from './pages/AvancePage'
import { FaltaConfigurar } from './pages/FaltaConfigurar'
import { LoginPage } from './pages/LoginPage'
import { MisSalidasPage } from './pages/MisSalidasPage'
import { PedidosPage } from './pages/PedidosPage'
import { PlanillaPage } from './pages/PlanillaPage'
import { ReportesPage } from './pages/ReportesPage'
import { RutaProtegida, SoloRoles } from './pages/RutaProtegida'
import { SalidasPage } from './pages/SalidasPage'
import { UsuariosPage } from './pages/UsuariosPage'
import type { Rol } from './auth/perfil'
import { Ventana, type Medida } from './Ventana'

/** La pantalla de cada opción del menú (el mapa no está: es el fondo de todas). */
const PANTALLAS: Record<string, ReactNode> = {
  '/salidas': <SalidasPage />,
  '/planilla': <PlanillaPage />,
  '/avisos': <AvisosPage />,
  '/pedidos': <PedidosPage />,
  '/mis-salidas': <MisSalidasPage />,
  '/reportes': <ReportesPage />,
  '/congregacion': <CongregacionPage />,
  '/usuarios': <UsuariosPage />,
}

/** Las que necesitan una ventana más ancha. */
const MEDIDAS: Record<string, Medida> = { '/salidas': 'ancha', '/planilla': 'ancha', '/reportes': 'ancha', '/mis-salidas': 'ancha' }

/** Cada pantalla del menú, con los roles que la pueden abrir. */
const pantallas = (() => {
  const porRuta = new Map<string, { opcion: (typeof MENU)[Rol][number]; roles: Rol[] }>()
  for (const rol of Object.keys(MENU) as Rol[]) {
    for (const opcion of MENU[rol]) {
      if (opcion.ruta === '/') continue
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
        <Route index element={null} />
        {pantallas.map(({ opcion, roles }) => (
          <Route
            key={opcion.ruta}
            path={opcion.ruta}
            element={
              <SoloRoles roles={roles}>
                <Ventana key={opcion.ruta} titulo={opcion.titulo} medida={MEDIDAS[opcion.ruta]}>
                  {PANTALLAS[opcion.ruta]}
                </Ventana>
              </SoloRoles>
            }
          />
        ))}
        <Route
          path="/salida/:fecha/:id"
          element={
            <Ventana key="cuadras" titulo="Cuadras de la salida" medida="ancha">
              <AvancePage />
            </Ventana>
          }
        />
      </Route>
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
