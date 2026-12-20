import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/**
 * Cliente de Supabase para la app, o null si faltan las variables de entorno
 * (en ese caso la app muestra una pantalla que explica qué configurar).
 * La sesión queda guardada en el navegador, así que sigue entrando sin internet.
 */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })
    : null
