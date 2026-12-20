import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LoginState } from 'ralph-login'
import { signInWithUsername } from 'ralph-login/supabase'
import { DOMINIO_USUARIOS } from '../lib/usuarios'
import { AuthContext, type Auth, type EstadoSesion } from './auth-context'
import { MENSAJES } from './mensajes'
import { borrarPerfilGuardado, cargarPerfil, type Perfil } from './perfil'

/** Devuelve el error a mostrar si el perfil no puede usar la app, o null si está todo bien. */
function problemaConPerfil(perfil: Perfil | null): string | null {
  if (!perfil) return MENSAJES.noHabilitado
  if (!perfil.activo) return MENSAJES.desactivado
  return null
}

export function AuthProvider({ client, children }: { client: SupabaseClient; children: ReactNode }) {
  const [sesion, setSesion] = useState<EstadoSesion>({ estado: 'cargando' })

  useEffect(() => {
    let vigente = true

    async function actualizar(userId: string | undefined) {
      if (!userId) {
        if (vigente) setSesion({ estado: 'sin-sesion' })
        return
      }
      const perfil = await cargarPerfil(client, userId)
      if (!vigente) return
      if (problemaConPerfil(perfil) || !perfil) {
        await client.auth.signOut()
        borrarPerfilGuardado()
        if (vigente) setSesion({ estado: 'sin-sesion' })
        return
      }
      setSesion({ estado: 'con-sesion', perfil })
    }

    client.auth.getSession().then(({ data }) => actualizar(data.session?.user.id))

    const { data } = client.auth.onAuthStateChange((evento, session) => {
      // El login y el cierre de sesión ya actualizan el estado por su cuenta.
      if (evento === 'SIGNED_OUT') setSesion({ estado: 'sin-sesion' })
      if (evento === 'USER_UPDATED') void actualizar(session?.user.id)
    })

    return () => {
      vigente = false
      data.subscription.unsubscribe()
    }
  }, [client])

  const ingresar = useCallback(
    async (_prev: LoginState, formData: FormData): Promise<LoginState> => {
      const resultado = await signInWithUsername(client, formData, { domain: DOMINIO_USUARIOS })
      if (resultado) return resultado

      const { data } = await client.auth.getUser()
      const perfil = data.user ? await cargarPerfil(client, data.user.id) : null
      const problema = problemaConPerfil(perfil)
      if (problema || !perfil) {
        await client.auth.signOut()
        borrarPerfilGuardado()
        return { error: problema ?? MENSAJES.noHabilitado }
      }
      setSesion({ estado: 'con-sesion', perfil })
      return null
    },
    [client],
  )

  const cerrarSesion = useCallback(async () => {
    // scope local: cierra en este dispositivo aunque no haya internet.
    await client.auth.signOut({ scope: 'local' })
    borrarPerfilGuardado()
    setSesion({ estado: 'sin-sesion' })
  }, [client])

  const valor = useMemo<Auth>(() => ({ ...sesion, client, ingresar, cerrarSesion }), [sesion, client, ingresar, cerrarSesion])

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}
