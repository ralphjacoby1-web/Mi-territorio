import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { LoginState } from 'ralph-login'
import { signInWithUsername } from 'ralph-login/supabase'
import { DOMINIO_USUARIOS } from '../lib/usuarios'
import { AuthContext, type Auth, type EstadoSesion } from './auth-context'
import { MENSAJES } from './mensajes'
import { borrarDatosLocales } from './datos-locales'
import { olvidarActividad, registrarActividad, sesionVencida, vigilarInactividad } from './inactividad'
import { cargarPerfil, type Perfil } from './perfil'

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
        borrarDatosLocales()
        if (vigente) setSesion({ estado: 'sin-sesion' })
        return
      }
      setSesion({ estado: 'con-sesion', perfil })
    }

    async function empezar() {
      // Si pasó demasiado tiempo desde el último uso, no se llega a mostrar nada.
      const vencida = sesionVencida()
      const { data } = await client.auth.getSession()
      if (vencida && data.session) {
        await client.auth.signOut({ scope: 'local' })
        borrarDatosLocales()
        if (vigente) setSesion({ estado: 'sin-sesion', porInactividad: true })
        return
      }
      if (vencida) olvidarActividad()
      await actualizar(data.session?.user.id)
    }
    void empezar()

    const { data } = client.auth.onAuthStateChange((evento, session) => {
      // El login y el cierre de sesión ya actualizan el estado por su cuenta.
      // Acá llegan los cierres de otra pestaña y las sesiones que venció Supabase.
      if (evento === 'SIGNED_OUT') {
        borrarDatosLocales()
        setSesion((s) => (s.estado === 'sin-sesion' ? s : { estado: 'sin-sesion' }))
      }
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
        borrarDatosLocales()
        return { error: problema ?? MENSAJES.noHabilitado }
      }
      registrarActividad()
      setSesion({ estado: 'con-sesion', perfil })
      return null
    },
    [client],
  )

  const cerrar = useCallback(
    async (porInactividad: boolean) => {
      // scope local: cierra en este dispositivo aunque no haya internet.
      await client.auth.signOut({ scope: 'local' })
      borrarDatosLocales()
      setSesion({ estado: 'sin-sesion', porInactividad })
    },
    [client],
  )
  const cerrarSesion = useCallback(() => cerrar(false), [cerrar])

  const adentro = sesion.estado === 'con-sesion'
  useEffect(() => (adentro ? vigilarInactividad(() => void cerrar(true)) : undefined), [adentro, cerrar])

  const valor = useMemo<Auth>(() => ({ ...sesion, client, ingresar, cerrarSesion }), [sesion, client, ingresar, cerrarSesion])

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}
