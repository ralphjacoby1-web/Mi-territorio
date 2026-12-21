import type { SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'
import type { Perfil } from '../auth/perfil'

type Cuenta = { email: string; password: string; perfil: Omit<Perfil, 'congregacion'> | null }

/**
 * Un Supabase de mentira para las pruebas: guarda las cuentas en memoria
 * y responde lo mismo que respondería el de verdad para lo que usa la app.
 */
export function supabaseFalso({
  cuentas = [],
  sesionDe,
  sinInternet = false,
  territorios = [],
}: {
  cuentas?: Cuenta[]
  /** Email de la cuenta que ya tiene la sesión abierta al cargar la app. */
  sesionDe?: string
  /** Si es true, la consulta del perfil falla como si no hubiera internet. */
  sinInternet?: boolean
  /** Lo que devuelve la función territorios_mapa. */
  territorios?: unknown[]
} = {}) {
  let actual = cuentas.find((c) => c.email === sesionDe) ?? null
  const usuario = () => (actual?.perfil ? { id: actual.perfil.id } : actual ? { id: 'sin-perfil' } : null)

  const auth = {
    getSession: vi.fn(async () => ({ data: { session: actual ? { user: usuario() } : null }, error: null })),
    getUser: vi.fn(async () => ({ data: { user: usuario() }, error: null })),
    signInWithPassword: vi.fn(async ({ email, password }: { email: string; password: string }) => {
      const cuenta = cuentas.find((c) => c.email === email && c.password === password)
      if (!cuenta) return { data: {}, error: new Error('Invalid login credentials') }
      actual = cuenta
      return { data: {}, error: null }
    }),
    signOut: vi.fn(async () => {
      actual = null
      return { error: null }
    }),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
  }

  const from = vi.fn(() => {
    let id: string | undefined
    const consulta = {
      select: () => consulta,
      eq: (_columna: string, valor: string) => {
        id = valor
        return consulta
      },
      maybeSingle: async () => {
        if (sinInternet) return { data: null, error: new Error('Failed to fetch') }
        const cuenta = cuentas.find((c) => c.perfil?.id === id)
        const data = cuenta?.perfil ? { ...cuenta.perfil, congregacion: { id: 1, nombre: 'Congregación Centro' } } : null
        return { data, error: null }
      },
    }
    return consulta
  })

  const rpc = vi.fn(async (funcion: string, _args?: Record<string, unknown>) => {
    if (sinInternet) return { data: null, error: new Error('Failed to fetch') }
    if (funcion === 'territorios_mapa') return { data: territorios, error: null }
    if (funcion === 'guardar_limite_territorio' || funcion === 'quitar_limite_territorio') return { data: null, error: null }
    if (funcion === 'restaurar_territorios') {
      const copia = _args?.p_copia as { features?: unknown[] } | undefined
      return { data: copia?.features?.length ?? 0, error: null }
    }
    return { data: null, error: new Error(`No existe ${funcion}`) }
  })

  return { client: { auth, from, rpc } as unknown as SupabaseClient, auth, from, rpc }
}

export const conductor: Cuenta = {
  email: 'juan.perez@mi-territorio.local',
  password: 'clave-juan',
  perfil: { id: 'u-juan', nombre: 'Juan Pérez', usuario: 'juan.perez', rol: 'conductor', activo: true },
}

export const encargado: Cuenta = {
  email: 'ana@mi-territorio.local',
  password: 'clave-ana',
  perfil: { id: 'u-ana', nombre: 'Ana Gómez', usuario: 'ana', rol: 'encargado', activo: true },
}

export const desactivado: Cuenta = {
  email: 'pedro@mi-territorio.local',
  password: 'clave-pedro',
  perfil: { id: 'u-pedro', nombre: 'Pedro', usuario: 'pedro', rol: 'conductor', activo: false },
}

export const sinPerfil: Cuenta = {
  email: 'nadie@mi-territorio.local',
  password: 'clave-nadie',
  perfil: null,
}
