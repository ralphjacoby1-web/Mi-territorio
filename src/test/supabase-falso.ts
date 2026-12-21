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
  tipos = [],
}: {
  cuentas?: Cuenta[]
  /** Email de la cuenta que ya tiene la sesión abierta al cargar la app. */
  sesionDe?: string
  /** Si es true, la consulta del perfil falla como si no hubiera internet. */
  sinInternet?: boolean
  /** Lo que devuelve la función territorios_mapa. */
  territorios?: unknown[]
  /** Los tipos de territorio de la congregación. */
  tipos?: { id: number; nombre: string; color: string }[]
} = {}) {
  const listaTipos = [...tipos]
  let proximoTipo = 100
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

  const from = vi.fn((tabla: string) => {
    if (tabla === 'tipos_territorio') return tablaTipos()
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

  /** Imita insert/update/delete/select de tipos_territorio, con el nombre único. */
  function tablaTipos() {
    let accion: { tipo: 'select' } | { tipo: 'insert'; fila: { nombre: string; color: string } } | { tipo: 'update'; cambios: object } | { tipo: 'delete' } = {
      tipo: 'select',
    }
    const responder = (id?: number) => {
      if (accion.tipo === 'insert') {
        const fila = accion.fila
        if (listaTipos.some((t) => t.nombre === fila.nombre)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
        const nuevo = { id: proximoTipo++, ...fila }
        listaTipos.push(nuevo)
        return { data: nuevo, error: null }
      }
      if (accion.tipo === 'update') {
        const i = listaTipos.findIndex((t) => t.id === id)
        if (i >= 0) listaTipos[i] = { ...listaTipos[i], ...accion.cambios }
        return { data: null, error: null }
      }
      if (accion.tipo === 'delete') {
        const i = listaTipos.findIndex((t) => t.id === id)
        if (i >= 0) listaTipos.splice(i, 1)
        return { data: null, error: null }
      }
      return { data: [...listaTipos], error: null }
    }
    const consulta = {
      select: () => consulta,
      order: async () => responder(),
      insert: (fila: { nombre: string; color: string }) => {
        accion = { tipo: 'insert', fila }
        return consulta
      },
      single: async () => responder(),
      update: (cambios: object) => {
        accion = { tipo: 'update', cambios }
        return consulta
      },
      delete: () => {
        accion = { tipo: 'delete' }
        return consulta
      },
      eq: async (_columna: string, valor: number) => responder(valor),
    }
    return consulta
  }

  const rpc = vi.fn(async (funcion: string, _args?: Record<string, unknown>) => {
    if (sinInternet) return { data: null, error: new Error('Failed to fetch') }
    if (funcion === 'territorios_mapa') return { data: territorios, error: null }
    if (funcion === 'guardar_limite_territorio' || funcion === 'quitar_limite_territorio' || funcion === 'asignar_tipo_territorio')
      return { data: null, error: null }
    if (funcion === 'restaurar_territorios') {
      const copia = _args?.p_copia as { features?: unknown[] } | undefined
      return { data: copia?.features?.length ?? 0, error: null }
    }
    return { data: null, error: new Error(`No existe ${funcion}`) }
  })

  return { client: { auth, from, rpc } as unknown as SupabaseClient, auth, from, rpc, tipos: listaTipos }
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
