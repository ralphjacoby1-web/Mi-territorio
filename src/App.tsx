import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { MENU } from './menu'
import { AvisosPage } from './pages/AvisosPage'
import { AvancePage } from './pages/AvancePage'
import { FaltaConfigurar } from './pages/FaltaConfigurar'
import { InicioPage } from './pages/InicioPage'
import { LoginPage } from './pages/LoginPage'
import { MapaPage } from './pages/MapaPage'
import { MisSalidasPage } from './pages/MisSalidasPage'
import { PedidosPage } from './pages/PedidosPage'
import { PlanillaPage } from './pages/PlanillaPage'
import { RutaProtegida, type Medida } from './pages/RutaProtegida'
import { SalidasPage } from './pages/SalidasPage'
import { UsuariosPage } from './pages/UsuariosPage'
import type { Rol } from './auth/perfil'

/** La pantalla de cada opción del menú. */
const PANTALLAS: Record<string, ReactNode> = {
  '/mapa': <MapaPage />,
  '/salidas': <SalidasPage />,
  '/planilla': <PlanillaPage />,
  '/avisos': <AvisosPage />,
  '/pedidos': <PedidosPage />,
  '/mis-salidas': <MisSalidasPage />,
  '/usuarios': <UsuariosPage />,
}

/** Las que no usan la medida común. */
const MEDIDAS: Record<string, Medida> = { '/mapa': 'entera', '/salidas': 'ancha', '/planilla': 'ancha', '/mis-salidas': 'ancha' }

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
        <Route key={opcion.ruta} element={<RutaProtegida roles={roles} medida={MEDIDAS[opcion.ruta]} />}>
          <Route path={opcion.ruta} element={PANTALLAS[opcion.ruta]} />
        </Route>
      ))}
      <Route element={<RutaProtegida medida="ancha" />}>
        <Route path="/salida/:fecha/:id" element={<AvancePage />} />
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
