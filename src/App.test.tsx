import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App, { Rutas } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { MENSAJES } from './auth/mensajes'
import { conductor, desactivado, encargado, sinPerfil, supabaseFalso } from './test/supabase-falso'

function abrir(client: SupabaseClient, ruta = '/') {
  return render(
    <AuthProvider client={client}>
      <MemoryRouter initialEntries={[ruta]}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
}

async function ingresar(usuario: string, contrasena: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByPlaceholderText('Tu usuario'), usuario)
  await user.type(screen.getByPlaceholderText('Tu contraseña'), contrasena)
  await user.click(screen.getByRole('button', { name: /entrar/i }))
}

describe('Mi territorio: login y menú', () => {
  it('sin las variables de Supabase muestra qué configurar', () => {
    render(<App client={null} />)
    expect(screen.getByRole('heading', { name: 'Falta configurar Supabase' })).toBeInTheDocument()
  })

  it('sin sesión manda al login', async () => {
    abrir(supabaseFalso().client, '/mis-salidas')
    expect(await screen.findByPlaceholderText('Tu usuario')).toBeInTheDocument()
  })

  it('el conductor entra con su nombre de usuario y ve su menú', async () => {
    const { client, auth } = supabaseFalso({ cuentas: [conductor, encargado] })
    abrir(client)
    await ingresar(' Juan.Perez ', 'clave-juan')

    expect(await screen.findByRole('heading', { name: 'Hola, Juan' })).toBeInTheDocument()
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'juan.perez@mi-territorio.local',
      password: 'clave-juan',
    })
    const menu = screen.getByRole('navigation', { name: 'Menú principal' })
    expect(menu).toHaveTextContent('Mis salidas')
    expect(menu).not.toHaveTextContent('Usuarios')
    expect(screen.getByText(/Conductor · Congregación Centro/)).toBeInTheDocument()
  })

  it('el encargado ve el menú del encargado', async () => {
    abrir(supabaseFalso({ cuentas: [encargado], sesionDe: encargado.email }).client)
    const menu = await screen.findByRole('navigation', { name: 'Menú principal' })
    expect(menu).toHaveTextContent('Usuarios')
    expect(menu).toHaveTextContent('Planilla')
    expect(menu).not.toHaveTextContent('Mis salidas')
  })

  it('con la contraseña mal muestra el error y no entra', async () => {
    abrir(supabaseFalso({ cuentas: [conductor] }).client)
    await ingresar('juan.perez', 'otra')
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos.')
  })

  it('sin internet no culpa a la contraseña', async () => {
    const { client, auth } = supabaseFalso({ cuentas: [conductor] })
    auth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: new AuthRetryableFetchError('Failed to fetch', 0) })
    abrir(client)
    await ingresar('juan.perez', 'clave-juan')
    expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJES.sinConexion)
  })

  it('si se corta internet justo después de entrar, no dice que el usuario no está habilitado', async () => {
    abrir(supabaseFalso({ cuentas: [conductor], sinInternet: true }).client)
    await ingresar('juan.perez', 'clave-juan')
    expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJES.sinConexion)
  })

  it('un usuario desactivado no entra', async () => {
    const { client, auth } = supabaseFalso({ cuentas: [desactivado] })
    abrir(client)
    await ingresar('pedro', 'clave-pedro')
    expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJES.desactivado)
    expect(auth.signOut).toHaveBeenCalled()
  })

  it('una cuenta sin fila en usuarios no entra', async () => {
    abrir(supabaseFalso({ cuentas: [sinPerfil] }).client)
    await ingresar('nadie', 'clave-nadie')
    expect(await screen.findByRole('alert')).toHaveTextContent(MENSAJES.noHabilitado)
  })

  it('cerrar sesión vuelve al login', async () => {
    const { client, auth } = supabaseFalso({ cuentas: [conductor], sesionDe: conductor.email })
    abrir(client)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByPlaceholderText('Tu usuario')).toBeInTheDocument()
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('el conductor no puede abrir pantallas del encargado', async () => {
    abrir(supabaseFalso({ cuentas: [conductor], sesionDe: conductor.email }).client, '/usuarios')
    expect(await screen.findByRole('heading', { name: 'Hola, Juan' })).toBeInTheDocument()
  })

  it('las pantallas que faltan dicen en qué entrega llegan', async () => {
    abrir(supabaseFalso({ cuentas: [encargado], sesionDe: encargado.email }).client, '/usuarios')
    expect(await screen.findByText('Esta pantalla llega en la entrega 4.')).toBeInTheDocument()
  })

  it('sin internet sigue adentro con el último perfil guardado', async () => {
    // Primero entra con internet, así queda guardado el perfil.
    const conInternet = supabaseFalso({ cuentas: [conductor], sesionDe: conductor.email })
    const { unmount } = abrir(conInternet.client)
    await screen.findByRole('heading', { name: 'Hola, Juan' })
    unmount()

    abrir(supabaseFalso({ cuentas: [conductor], sesionDe: conductor.email, sinInternet: true }).client)
    expect(await screen.findByRole('heading', { name: 'Hola, Juan' })).toBeInTheDocument()
  })

  it('sin internet y sin perfil guardado no deja entrar', async () => {
    const { client, auth } = supabaseFalso({ cuentas: [conductor], sesionDe: conductor.email, sinInternet: true })
    abrir(client)
    expect(await screen.findByPlaceholderText('Tu usuario')).toBeInTheDocument()
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled())
  })
})
