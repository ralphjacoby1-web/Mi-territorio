import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import type { Rol } from '../auth/perfil'

export type Usuario = {
  id: string
  nombre: string
  rol: Rol
  activo: boolean
  /** El único que maneja a los encargados. No se cambia desde la app. */
  administrador: boolean
  grupo_id: number | null
}
export type UsuarioNuevo = { nombre: string; usuario: string; rol: Rol; contrasena: string }

/** La función "usuarios" de Supabase no contesta: lo más probable es que todavía no se haya publicado. */
export class FuncionSinActivar extends Error {
  constructor() {
    super('Falta activar la función "usuarios" en Supabase. Los pasos están en el README, en "Usuarios".')
  }
}

/** Todos los usuarios de la congregación, también los desactivados. */
export async function cargarUsuarios(client: SupabaseClient): Promise<Usuario[]> {
  const { data, error } = await client.from('usuarios').select('id, nombre, rol, activo, administrador, grupo_id').order('nombre')
  if (error) throw error
  return (data ?? []) as Usuario[]
}

export async function editarUsuario(client: SupabaseClient, id: string, cambios: Partial<Omit<Usuario, 'id' | 'administrador'>>): Promise<void> {
  const { data, error } = await client.from('usuarios').update(cambios).eq('id', id).select('id')
  if (error) throw error
  if (!data?.length) throw new Error('No se pudo cambiar este usuario. Volvé a abrir la pantalla.')
}

/** Lo que necesita la clave secreta pasa por la Edge Function (supabase/functions/usuarios). */
async function llamar<T>(client: SupabaseClient, cuerpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.functions.invoke('usuarios', { body: cuerpo })
  if (!error) return data as T
  if (error instanceof FunctionsHttpError) {
    const respuesta = error.context as Response
    const detalle = (await respuesta.json().catch(() => null)) as { error?: unknown } | null
    if (typeof detalle?.error === 'string') throw new Error(detalle.error)
    if (respuesta.status === 404) throw new FuncionSinActivar()
    throw new Error('Supabase no pudo hacer el cambio. Probá de nuevo en un rato.')
  }
  // Si la función no existe, el navegador corta el pedido antes de ver el 404.
  if (error instanceof FunctionsFetchError && navigator.onLine) throw new FuncionSinActivar()
  throw new Error('No hay conexión. Probá de nuevo en un rato.')
}

/** Con qué usuario entra cada uno, por id. No se puede leer de la tabla: solo se lo dice la función al encargado. */
export async function cargarNombresDeUsuario(client: SupabaseClient): Promise<Record<string, string>> {
  const { usuarios } = await llamar<{ usuarios: { id: string; usuario: string }[] }>(client, { accion: 'lista' })
  return Object.fromEntries(usuarios.map((u) => [u.id, u.usuario]))
}

export function crearUsuario(client: SupabaseClient, nuevo: UsuarioNuevo): Promise<{ id: string; usuario: string }> {
  return llamar(client, { accion: 'crear', ...nuevo })
}

export function cambiarContrasena(client: SupabaseClient, id: string, contrasena: string): Promise<{ id: string; usuario: string }> {
  return llamar(client, { accion: 'contrasena', id, contrasena })
}

/** "Juan Carlos Pérez" → "juan.perez", o "juan.perez2" si ya está usado. */
export function sugerirUsuario(nombre: string, usados: string[] = []): string {
  const palabras = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/\s+/)
    .map((p) => p.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
  if (palabras.length === 0) return ''
  const base = (palabras.length === 1 ? palabras[0] : `${palabras[0]}.${palabras.at(-1)}`).slice(0, 55)
  let usuario = base
  for (let n = 2; usados.includes(usuario); n++) usuario = `${base}${n}`
  return usuario
}

const PALABRAS = (
  'arena barco bosque brisa cielo costa duna faro flor fuego gaviota hoja huerta isla jardin lago laguna limon lluvia luna ' +
  'madera manzana mapa marea mate miel monte muelle naranja nieve norte nube ola olivo orilla palmera pampa papel pino playa ' +
  'puente puerto rama rio roca rueda sendero sierra sol sombra trigo trueno valle vela ventana verano viento'
).split(' ')

function alAzar(hasta: number): number {
  // Se descartan los valores del final para que todos tengan la misma probabilidad.
  const limite = Math.floor(2 ** 32 / hasta) * hasta
  const n = new Uint32Array(1)
  do crypto.getRandomValues(n)
  while (n[0] >= limite)
  return n[0] % hasta
}

/** Una contraseña fácil de dictar y de escribir en el celular: "faro-mate-nube-4821". */
export function generarContrasena(): string {
  const palabras = Array.from({ length: 3 }, () => PALABRAS[alAzar(PALABRAS.length)])
  return [...palabras, String(alAzar(10_000)).padStart(4, '0')].join('-')
}

/** El mensaje para mandarle a la persona con lo que necesita para entrar. */
export function mensajeDeAcceso(nombre: string, usuario: string, contrasena: string, direccion = window.location.origin): string {
  return `Hola, ${nombre.trim().split(/\s+/)[0]}. Ya podés entrar a Mi territorio: ${direccion}\nUsuario: ${usuario}\nContraseña: ${contrasena}`
}
