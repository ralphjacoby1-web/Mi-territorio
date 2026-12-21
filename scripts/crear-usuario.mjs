// Crea un usuario de Mi territorio (en Supabase Auth y en la tabla usuarios).
//
// Uso (en tu compu, con SUPABASE_SECRET_KEY en .env.local):
//   node --env-file=.env.local scripts/crear-usuario.mjs \
//     --usuario juan.perez --nombre "Juan Pérez" --rol conductor --congregacion 1 --contrasena "una-clave"
//
// --rol es "encargado" o "conductor". --congregacion es el id de la tabla congregaciones.
import { parseArgs } from 'node:util'
import { createClient } from '@supabase/supabase-js'

const { values: a } = parseArgs({
  options: {
    usuario: { type: 'string' },
    nombre: { type: 'string' },
    rol: { type: 'string', default: 'conductor' },
    congregacion: { type: 'string' },
    contrasena: { type: 'string' },
  },
})

function salir(mensaje) {
  console.error(mensaje)
  process.exit(1)
}

const url = process.env.VITE_SUPABASE_URL
const secreta = process.env.SUPABASE_SECRET_KEY
const dominio = process.env.VITE_USUARIOS_DOMINIO ?? 'mi-territorio.local'
if (!url || !secreta) salir('Faltan VITE_SUPABASE_URL y SUPABASE_SECRET_KEY en .env.local.')
if (!a.usuario || !a.nombre || !a.congregacion || !a.contrasena) {
  salir('Faltan datos: --usuario, --nombre, --congregacion y --contrasena son obligatorios.')
}
if (a.contrasena.length < 8) salir('La contraseña tiene que tener al menos 8 letras o números.')
if (!['encargado', 'conductor'].includes(a.rol)) salir('--rol tiene que ser "encargado" o "conductor".')

// Igual que usernameToEmail de ralph-login/supabase: minúsculas y sin espacios.
const usuario = a.usuario.trim().toLowerCase()
if (!/^[a-z0-9._-]+$/.test(usuario)) salir('El usuario solo puede tener letras, números, punto, guion y guion bajo.')
const email = `${usuario}@${dominio}`

const supabase = createClient(url, secreta, { auth: { persistSession: false } })

const { data, error } = await supabase.auth.admin.createUser({
  email,
  password: a.contrasena,
  email_confirm: true,
})
if (error) salir(`No se pudo crear en Auth: ${error.message}`)

const { error: errorFila } = await supabase.from('usuarios').insert({
  id: data.user.id,
  congregacion_id: Number(a.congregacion),
  nombre: a.nombre,
  usuario,
  rol: a.rol,
})
if (errorFila) {
  await supabase.auth.admin.deleteUser(data.user.id)
  salir(`No se pudo guardar en usuarios (se deshizo el alta): ${errorFila.message}`)
}

console.log(`Listo: ${a.nombre} entra con el usuario "${usuario}" (${a.rol}).`)
