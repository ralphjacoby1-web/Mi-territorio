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
import { ProximamentePage } from './pages/ProximamentePage'
import { RutaProtegida } from './pages/RutaProtegida'
import { SalidasPage } from './pages/SalidasPage'
import type { Rol } from './auth/perfil'

/** Pantallas del menú que ya están hechas; el resto muestra "Próximamente". */
const PANTALLAS_LISTAS: Record<string, ReactNode> = {
  '/mapa': <MapaPage />,
  '/salidas': <SalidasPage />,
  '/planilla': <PlanillaPage />,
  '/avisos': <AvisosPage />,
  '/pedidos': <PedidosPage />,
  '/mis-salidas': <MisSalidasPage />,
}

/** Pantallas con mapa, que usan todo el ancho. */
const PANTALLAS_ANCHAS = new Set(['/mapa', '/salidas', '/planilla', '/mis-salidas'])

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
        <Route key={opcion.ruta} element={<RutaProtegida roles={roles} ancha={PANTALLAS_ANCHAS.has(opcion.ruta)} />}>
          <Route path={opcion.ruta} element={PANTALLAS_LISTAS[opcion.ruta] ?? <ProximamentePage opcion={opcion} />} />
        </Route>
      ))}
      <Route element={<RutaProtegida ancha />}>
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
