// Edge Function "usuarios": lo que la pantalla Usuarios no puede hacer desde el navegador
// porque necesita la clave secreta de Supabase. Supabase le pasa esa clave sola a la función:
// no hay que copiarla en ningún lado.
//
// Se llama con la sesión de quien está usando la app y solo le responde a un encargado activo,
// siempre sobre los usuarios de su propia congregación. El encargado maneja a los conductores;
// crear encargados y cambiarles la contraseña es solo del administrador:
//   { accion: 'lista' }                                    con qué usuario entra cada uno
//   { accion: 'crear', nombre, usuario, rol, contrasena }  da de alta un usuario
//   { accion: 'contrasena', id, contrasena }               le pone una contraseña nueva
//
// Se publica desde el panel de Supabase (ver README, "Usuarios"). Si cambia, hay que volver a pegarla.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const ENCABEZADOS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** Un problema que se le puede mostrar tal cual a la persona. */
class Problema extends Error {
  estado: number
  constructor(mensaje: string, estado = 400) {
    super(mensaje)
    this.estado = estado
  }
}

function responder(cuerpo: unknown, estado = 200) {
  return Response.json(cuerpo, { status: estado, headers: ENCABEZADOS })
}

/** La clave secreta que Supabase le da a la función (la nueva o, si el proyecto no la tiene, la anterior). */
function claveSecreta(): string {
  const nuevas = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>
  const clave = nuevas.default ?? Object.values(nuevas)[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!clave) throw new Error('Supabase no le pasó la clave secreta a la función.')
  return clave
}

/** Quién llama. Tiene que ser un encargado activo: se mira en la base, no en lo que manda la app. */
async function encargadoQueLlama(admin: SupabaseClient, req: Request) {
  const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '')
  const { data } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  if (!data.user) throw new Problema('Tu sesión venció. Volvé a entrar.', 401)
  const { data: fila, error } = await admin.from('usuarios').select('congregacion_id, rol, activo, administrador').eq('id', data.user.id).maybeSingle()
  if (error) throw error
  if (!fila?.activo || fila.rol !== 'encargado') throw new Problema('Los usuarios los maneja el encargado de territorios.', 403)
  return { id: data.user.id, congregacion: fila.congregacion_id as number, administrador: fila.administrador === true }
}
type Quien = Awaited<ReturnType<typeof encargadoQueLlama>>

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor : ''
}

function validarContrasena(valor: unknown): string {
  const contrasena = texto(valor)
  if (contrasena.length < 8) throw new Problema('La contraseña tiene que tener al menos 8 letras o números.')
  // Supabase Auth no acepta más de 72 bytes.
  if (new TextEncoder().encode(contrasena).length > 72) throw new Problema('La contraseña es demasiado larga.')
  return contrasena
}

/** Los rechazos de Supabase Auth por la contraseña, en castellano. El resto sigue como error. */
function errorDeAuth(error: { code?: string }): unknown {
  return error.code === 'weak_password' ? new Problema('Supabase no acepta esa contraseña porque es muy fácil. Probá con otra más larga.') : error
}

async function crear(admin: SupabaseClient, { congregacion, administrador }: Quien, datos: Record<string, unknown>) {
  const nombre = texto(datos.nombre).trim()
  const usuario = texto(datos.usuario).trim().toLowerCase()
  if (!nombre) throw new Problema('Escribí el nombre.')
  if (nombre.length > 120) throw new Problema('El nombre es demasiado largo.')
  if (!/^[a-z0-9._-]{1,60}$/.test(usuario)) {
    throw new Problema('El usuario solo puede tener letras sin acento, números, punto, guion y guion bajo.')
  }
  if (datos.rol !== 'encargado' && datos.rol !== 'conductor') throw new Problema('Elegí si es encargado o conductor.')
  if (datos.rol === 'encargado' && !administrador) throw new Problema('Solo el administrador puede crear encargados.', 403)
  const password = validarContrasena(datos.contrasena)
  const repetido = new Problema(`Ya existe el usuario "${usuario}". Elegí otro.`, 409)

  // El mismo email interno que arma la pantalla de login (src/lib/usuarios.ts).
  const dominio = Deno.env.get('USUARIOS_DOMINIO') ?? 'mi-territorio.local'
  const { data, error } = await admin.auth.admin.createUser({ email: `${usuario}@${dominio}`, password, email_confirm: true })
  if (error) throw error.code === 'email_exists' ? repetido : errorDeAuth(error)

  const { error: errorFila } = await admin
    .from('usuarios')
    .insert({ id: data.user.id, congregacion_id: congregacion, nombre, usuario, rol: datos.rol })
  if (errorFila) {
    // Sin su fila no podría entrar, y el nombre quedaría ocupado: se deshace el alta.
    const { error: errorBorrar } = await admin.auth.admin.deleteUser(data.user.id)
    if (errorBorrar) console.error('Quedó una cuenta sin fila en usuarios:', data.user.id, errorBorrar)
    throw errorFila.code === '23505' ? repetido : errorFila
  }
  return { id: data.user.id, usuario }
}

async function cambiarContrasena(admin: SupabaseClient, quien: Quien, datos: Record<string, unknown>) {
  const password = validarContrasena(datos.contrasena)
  const id = texto(datos.id)
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Problema('Ese usuario ya no existe.', 404)
  const { data: fila, error } = await admin
    .from('usuarios')
    .select('id, usuario, rol')
    .eq('id', id)
    .eq('congregacion_id', quien.congregacion)
    .maybeSingle()
  if (error) throw error
  if (!fila) throw new Problema('Ese usuario ya no existe.', 404)
  // Con la contraseña de otro encargado (o del administrador) entraría como él.
  if (fila.rol !== 'conductor' && id.toLowerCase() !== quien.id && !quien.administrador) {
    throw new Problema('La contraseña de un encargado la cambia solo el administrador.', 403)
  }
  const { error: errorAuth } = await admin.auth.admin.updateUserById(id, { password })
  if (errorAuth) throw errorDeAuth(errorAuth)
  return { id, usuario: fila.usuario }
}

async function lista(admin: SupabaseClient, congregacion: number) {
  const { data, error } = await admin.from('usuarios').select('id, usuario').eq('congregacion_id', congregacion)
  if (error) throw error
  return { usuarios: data }
}

async function atender(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: ENCABEZADOS })
  try {
    if (req.method !== 'POST') throw new Problema('Pedido no válido.', 405)
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, claveSecreta(), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const quien = await encargadoQueLlama(admin, req)
    const datos = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
    if (datos.accion === 'lista') return responder(await lista(admin, quien.congregacion))
    if (datos.accion === 'crear') return responder(await crear(admin, quien, datos))
    if (datos.accion === 'contrasena') return responder(await cambiarContrasena(admin, quien, datos))
    throw new Problema('Pedido no válido.')
  } catch (err) {
    if (err instanceof Problema) return responder({ error: err.message }, err.estado)
    // El detalle queda solo en los registros de la función.
    console.error(err)
    return responder({ error: 'Algo falló en el servidor. Probá de nuevo en un rato.' }, 500)
  }
}

Deno.serve(atender)
