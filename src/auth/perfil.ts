import type { SupabaseClient } from '@supabase/supabase-js'

export type Rol = 'encargado' | 'conductor'

/** Los datos del usuario que entró, de la tabla usuarios. */
export type Perfil = {
  id: string
  nombre: string
  usuario: string
  rol: Rol
  activo: boolean
  congregacion: { id: number; nombre: string } | null
}

const CLAVE_CACHE = 'mi-territorio:perfil'

type Fila = Omit<Perfil, 'congregacion'> & {
  congregacion: { id: number; nombre: string } | { id: number; nombre: string }[] | null
}

/**
 * Trae el perfil de la base. Si no hay internet, devuelve el último guardado
 * de ese mismo usuario para que la app siga andando.
 */
export async function cargarPerfil(client: SupabaseClient, userId: string): Promise<Perfil | null> {
  const { data, error } = await client
    .from('usuarios')
    .select('id, nombre, usuario, rol, activo, congregacion:congregaciones(id, nombre)')
    .eq('id', userId)
    .maybeSingle<Fila>()

  if (error) {
    const guardado = leerPerfilGuardado()
    return guardado?.id === userId ? guardado : null
  }
  if (!data) return null

  const congregacion = Array.isArray(data.congregacion) ? (data.congregacion[0] ?? null) : data.congregacion
  const perfil: Perfil = { ...data, congregacion }
  guardarPerfil(perfil)
  return perfil
}

export function leerPerfilGuardado(): Perfil | null {
  try {
    const texto = localStorage.getItem(CLAVE_CACHE)
    return texto ? (JSON.parse(texto) as Perfil) : null
  } catch {
    return null
  }
}

function guardarPerfil(perfil: Perfil) {
  try {
    localStorage.setItem(CLAVE_CACHE, JSON.stringify(perfil))
  } catch {
    // Sin lugar o sin permiso: no pasa nada, solo no queda para usar sin internet.
  }
}

export function borrarPerfilGuardado() {
  try {
    localStorage.removeItem(CLAVE_CACHE)
  } catch {
    // nada
  }
}
