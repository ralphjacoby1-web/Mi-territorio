import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Prueba la Edge Function de verdad (supabase/functions/usuarios) con una base y un Supabase Auth en memoria. */
type Fila = { id: string; congregacion_id: number; nombre: string; usuario: string; rol: string; activo: boolean; administrador?: boolean }

const ANA = '00000000-0000-0000-0000-000000000001'
const JUAN = '00000000-0000-0000-0000-000000000002'
const AJENO = '00000000-0000-0000-0000-000000000003'
const NUEVO = '00000000-0000-0000-0000-000000000009'

let filas: Fila[]
let cuentas: Record<string, { email?: string; password: string }>
let errorAlInsertar: { code: string } | null

const falso = vi.hoisted(() => ({ createClient: vi.fn() }))
vi.mock('@supabase/supabase-js', () => falso)

let atender: (req: Request) => Promise<Response>
const entorno: Record<string, string> = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}' }
vi.stubGlobal('Deno', { env: { get: (k: string) => entorno[k] }, serve: (f: typeof atender) => (atender = f) })
// La ruta va en una variable para que TypeScript no revise acá un archivo de Deno.
const ruta = '../../supabase/functions/usuarios/index.ts'
await import(/* @vite-ignore */ ruta)

function tabla() {
  let lista = [...filas]
  const consulta = {
    select: () => consulta,
    eq: (columna: keyof Fila, valor: unknown) => {
      lista = lista.filter((f) => f[columna] === valor)
      return consulta
    },
    maybeSingle: async () => ({ data: lista[0] ?? null, error: null }),
    insert: async (fila: Omit<Fila, 'activo'>) => {
      if (errorAlInsertar) return { error: errorAlInsertar }
      filas.push({ activo: true, ...fila })
      return { error: null }
    },
    then: (r: (v: unknown) => void) => r({ data: lista.map(({ id, usuario }) => ({ id, usuario })), error: null }),
  }
  return consulta
}

beforeEach(() => {
  errorAlInsertar = null
  filas = [
    { id: ANA, congregacion_id: 1, nombre: 'Ana', usuario: 'ana', rol: 'encargado', activo: true },
    { id: JUAN, congregacion_id: 1, nombre: 'Juan', usuario: 'juan', rol: 'conductor', activo: true },
    { id: AJENO, congregacion_id: 2, nombre: 'Ajeno', usuario: 'ajeno', rol: 'encargado', activo: true },
  ]
  cuentas = { [JUAN]: { email: 'juan@mi-territorio.local', password: 'vieja-clave' }, [AJENO]: { password: 'vieja-clave' } }
  falso.createClient.mockReturnValue({
    from: tabla,
    auth: {
      // El token de las pruebas es directamente el id.
      getUser: async (token: string) => ({ data: { user: token.length === 36 ? { id: token } : null } }),
      admin: {
        createUser: async (c: { email: string; password: string }) => {
          if (Object.values(cuentas).some((x) => x.email === c.email)) return { data: {}, error: { code: 'email_exists' } }
          cuentas[NUEVO] = { email: c.email, password: c.password }
          return { data: { user: { id: NUEVO } }, error: null }
        },
        updateUserById: async (id: string, c: { password: string }) => {
          cuentas[id].password = c.password
          return { error: null }
        },
        deleteUser: async (id: string) => {
          delete cuentas[id]
          return { error: null }
        },
      },
    },
  })
})

async function llamar(quien: string | null, cuerpo: unknown) {
  const r = await atender(
    new Request('https://x.supabase.co/functions/v1/usuarios', {
      method: 'POST',
      headers: quien ? { Authorization: `Bearer ${quien}` } : {},
      body: JSON.stringify(cuerpo),
    }),
  )
  return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> }
}
const alta = { accion: 'crear', nombre: ' Marta Díaz ', usuario: ' Marta.Diaz ', rol: 'conductor', contrasena: 'clave-1234' }

describe('función usuarios', () => {
  it('usa la clave secreta que le da Supabase y contesta la consulta previa del navegador', async () => {
    await llamar(ANA, { accion: 'lista' })
    expect(falso.createClient).toHaveBeenLastCalledWith('https://x.supabase.co', 'sb_secret_x', expect.anything())
    const r = await atender(new Request('https://x/', { method: 'OPTIONS' }))
    expect(r.status).toBe(200)
    expect(r.headers.get('Access-Control-Allow-Headers')).toContain('authorization')
  })

  it('solo le contesta a un encargado activo', async () => {
    for (const accion of [{ accion: 'lista' }, alta, { accion: 'contrasena', id: ANA, contrasena: 'clave-1234' }]) {
      expect((await llamar(null, accion)).estado).toBe(401)
      expect((await llamar(JUAN, accion)).estado).toBe(403)
      expect((await llamar(NUEVO, accion)).estado).toBe(403)
    }
    filas[0].activo = false
    expect((await llamar(ANA, alta)).estado).toBe(403)
    expect(filas).toHaveLength(3)
  })

  it('lista solo a los de su congregación', async () => {
    expect((await llamar(ANA, { accion: 'lista' })).cuerpo).toEqual({
      usuarios: [
        { id: ANA, usuario: 'ana' },
        { id: JUAN, usuario: 'juan' },
      ],
    })
  })

  it('crea el usuario en la congregación del encargado, aunque pidan otra', async () => {
    const { estado, cuerpo } = await llamar(ANA, { ...alta, congregacion_id: 2, id: AJENO })
    expect(estado).toBe(200)
    expect(cuerpo).toEqual({ id: NUEVO, usuario: 'marta.diaz' })
    expect(filas.at(-1)).toEqual({ id: NUEVO, congregacion_id: 1, nombre: 'Marta Díaz', usuario: 'marta.diaz', rol: 'conductor', activo: true })
    expect(cuentas[NUEVO]).toEqual({ email: 'marta.diaz@mi-territorio.local', password: 'clave-1234' })
  })

  it('rechaza datos que no sirven, sin crear nada', async () => {
    for (const mal of [{ nombre: ' ' }, { usuario: 'josé' }, { usuario: 'a b' }, { rol: 'admin' }, { contrasena: 'corta' }, { contrasena: 'x'.repeat(73) }]) {
      expect((await llamar(ANA, { ...alta, ...mal })).estado).toBe(400)
    }
    expect((await llamar(ANA, null)).estado).toBe(400)
    expect(cuentas[NUEVO]).toBeUndefined()
  })

  it('solo el administrador crea encargados', async () => {
    const r = await llamar(ANA, { ...alta, rol: 'encargado' })
    expect(r).toEqual({ estado: 403, cuerpo: { error: 'Solo el administrador puede crear encargados.' } })
    expect(cuentas[NUEVO]).toBeUndefined()
    filas[0].administrador = true
    expect((await llamar(ANA, { ...alta, rol: 'encargado' })).estado).toBe(200)
    expect(filas.at(-1)).toMatchObject({ id: NUEVO, rol: 'encargado' })
    expect(filas.at(-1)?.administrador).toBeUndefined()
  })

  it('un encargado no cambia la contraseña de otro encargado, pero sí la suya', async () => {
    const LUZ = '00000000-0000-0000-0000-000000000004'
    filas.push({ id: LUZ, congregacion_id: 1, nombre: 'Luz', usuario: 'luz', rol: 'encargado', activo: true, administrador: true })
    cuentas[LUZ] = { password: 'vieja-clave' }
    cuentas[ANA] = { password: 'vieja-clave' }
    expect((await llamar(ANA, { accion: 'contrasena', id: LUZ, contrasena: 'nueva-clave' })).estado).toBe(403)
    expect(cuentas[LUZ].password).toBe('vieja-clave')
    expect((await llamar(ANA, { accion: 'contrasena', id: ANA, contrasena: 'nueva-clave' })).estado).toBe(200)
    expect((await llamar(LUZ, { accion: 'contrasena', id: ANA, contrasena: 'otra-clave' })).estado).toBe(200)
    expect(cuentas[ANA].password).toBe('otra-clave')
  })

  it('avisa si el usuario ya existe', async () => {
    const r = await llamar(ANA, { ...alta, usuario: 'juan' })
    expect(r).toEqual({ estado: 409, cuerpo: { error: 'Ya existe el usuario "juan". Elegí otro.' } })
  })

  it('si no se puede guardar la fila, deshace la cuenta y no cuenta el error interno', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {})
    errorAlInsertar = { code: '42501' }
    const r = await llamar(ANA, alta)
    expect(r).toEqual({ estado: 500, cuerpo: { error: 'Algo falló en el servidor. Probá de nuevo en un rato.' } })
    expect(cuentas[NUEVO]).toBeUndefined()
    consola.mockRestore()
  })

  it('cambia contraseñas solo en su congregación', async () => {
    expect((await llamar(ANA, { accion: 'contrasena', id: JUAN, contrasena: 'nueva-clave' })).cuerpo).toEqual({ id: JUAN, usuario: 'juan' })
    expect(cuentas[JUAN].password).toBe('nueva-clave')
    expect((await llamar(ANA, { accion: 'contrasena', id: AJENO, contrasena: 'nueva-clave' })).estado).toBe(404)
    expect(cuentas[AJENO].password).toBe('vieja-clave')
  })
})
