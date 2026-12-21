import { createContext, useContext } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LoginAction } from 'ralph-login'
import type { Perfil } from './perfil'

export type EstadoSesion =
  | { estado: 'cargando' }
  | { estado: 'sin-sesion'; /** Se cerró sola por falta de uso. */ porInactividad?: boolean }
  | { estado: 'con-sesion'; perfil: Perfil }

export type Auth = EstadoSesion & {
  /** El cliente de Supabase, para que las pantallas consulten la base. */
  client: SupabaseClient
  /** La acción que se le pasa a la pantalla de login. */
  ingresar: LoginAction
  cerrarSesion: () => Promise<void>
}

export const AuthContext = createContext<Auth | null>(null)

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth tiene que usarse dentro de <AuthProvider>.')
  return auth
}
