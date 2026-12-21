import type { SupabaseClient } from '@supabase/supabase-js'

export type Rol = 'encargado' | 'conductor'

/** Los datos del usuario que entró, de la tabla usuarios (el nombre de usuario no se puede leer desde la app). */
export type Perfil = {
  id: string
  nombre: string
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
 * de ese mismo usuario para que la app siga andando. Si tampoco hay uno guardado, falla:
 * null quiere decir que la base respondió y el usuario no está.
 */
export async function cargarPerfil(client: SupabaseClient, userId: string): Promise<Perfil | null> {
  const { data, error } = await client
    .from('usuarios')
    .select('id, nombre, rol, activo, congregacion:congregaciones(id, nombre)')
    .eq('id', userId)
    .maybeSingle<Fila>()

  if (error) {
    const guardado = leerPerfilGuardado()
    if (guardado?.id === userId) return guardado
    throw error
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
