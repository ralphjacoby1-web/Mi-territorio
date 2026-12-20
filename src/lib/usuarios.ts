/**
 * Dominio del email interno con el que cada usuario existe en Supabase Auth
 * (juan.perez → juan.perez@mi-territorio.local). No hace falta que exista de verdad.
 * Tiene que ser el mismo que usa scripts/crear-usuario.mjs.
 */
export const DOMINIO_USUARIOS = import.meta.env.VITE_USUARIOS_DOMINIO ?? 'mi-territorio.local'
