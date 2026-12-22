import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import { hoyLocal, type Salida } from '../salidas/salidas'
import { encargado, supabaseFalso } from '../test/supabase-falso'
import { generarContrasena, mensajeDeAcceso, sugerirUsuario } from './usuarios'

const personas = [
  { id: 'u-ana', nombre: 'Ana Gómez', rol: 'encargado', administrador: true },
  { id: 'u-juan', nombre: 'Juan Pérez', rol: 'conductor' },
  { id: 'u-pedro', nombre: 'Pedro Baja', rol: 'conductor', activo: false },
]
const entranCon = { 'u-ana': 'ana', 'u-juan': 'juan.perez', 'u-pedro': 'pedro' }

function abrir(opciones: Parameters<typeof supabaseFalso>[0] = {}) {
  const falso = supabaseFalso({ cuentas: [encargado], sesionDe: encargado.email, conductores: personas, entranCon, ...opciones })
  render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={['/usuarios']}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return { ...falso, user: userEvent.setup() }
}

const tarjetaDe = (nombre: string) => screen.findByRole('listitem', { name: nombre })
/** Al tocar a una persona aparecen sus botones. */
async function abrirA(nombre: string) {
  const persona = await tarjetaDe(nombre)
  await userEvent.click(within(persona).getByRole('button', { name: `Ver a ${nombre}` }))
  return persona
}

describe('ayudas', () => {
  it('sugiere el usuario con el primer nombre y el último apellido, sin repetir', () => {
    expect(sugerirUsuario('Juan Carlos Pérez')).toBe('juan.perez')
    expect(sugerirUsuario('  María  Ñandú ')).toBe('maria.nandu')
    expect(sugerirUsuario('Facundo')).toBe('facundo')
    expect(sugerirUsuario(' ')).toBe('')
    expect(sugerirUsuario('Juan Pérez', ['juan.perez', 'juan.perez2'])).toBe('juan.perez3')
  })

  it('las contraseñas sugeridas son fáciles de escribir y no se repiten', () => {
    const varias = Array.from({ length: 50 }, generarContrasena)
    for (const c of varias) expect(c).toMatch(/^[a-z]+-[a-z]+-[a-z]+-\d{4}$/)
    expect(new Set(varias).size).toBe(50)
  })

  it('arma el mensaje para pasarle', () => {
    expect(mensajeDeAcceso('Juan Pérez', 'juan.perez', 'clave-1234', 'https://ejemplo.app')).toBe(
      'Hola, Juan. Ya podés entrar a Mi territorio: https://ejemplo.app\nUsuario: juan.perez\nContraseña: clave-1234',
    )
  })
})

describe('pantalla de usuarios', () => {
  it('muestra activos y desactivados, con qué usuario entran, y no deja desactivarse a uno mismo', async () => {
    abrir()
    expect(await screen.findByText(/entra como juan\.perez/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Desactivados' })).getByText('Pedro Baja')).toBeInTheDocument()
    const yo = await abrirA('Ana Gómez')
    expect(within(yo).queryByRole('button', { name: 'Desactivar' })).not.toBeInTheDocument()
    await userEvent.click(within(yo).getByRole('button', { name: 'Editar' }))
    const ventana = screen.getByRole('dialog', { name: 'Editar a Ana Gómez' })
    expect(within(ventana).getByLabelText('Nombre y apellido')).toBeInTheDocument()
    expect(within(ventana).queryByLabelText('Qué puede hacer')).not.toBeInTheDocument()
  })

  it('agrega un conductor y muestra los datos para pasarle', async () => {
    const { user, invoke } = abrir()
    await user.click(await screen.findByRole('button', { name: 'Agregar usuario' }))
    await user.type(screen.getByLabelText('Nombre y apellido'), 'Marta Díaz')
    expect(screen.getByLabelText('Usuario para entrar')).toHaveValue('marta.diaz')
    const contrasena = (screen.getByLabelText(/^Contraseña/) as HTMLInputElement).value
    await user.click(screen.getByRole('button', { name: 'Crear usuario' }))
    const datos = await screen.findByRole('dialog', { name: 'Se creó el usuario de Marta Díaz' })
    expect(datos).toHaveTextContent('Usuario: marta.diaz')
    expect(datos).toHaveTextContent(`Contraseña: ${contrasena}`)
    expect(invoke).toHaveBeenCalledWith('usuarios', {
      body: { accion: 'crear', nombre: 'Marta Díaz', usuario: 'marta.diaz', rol: 'conductor', contrasena },
    })
    expect(await tarjetaDe('Marta Díaz')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ya se los pasé' }))
    expect(screen.queryByText(new RegExp(contrasena))).not.toBeInTheDocument()
  })

  it('si el usuario ya existe lo dice y no pierde lo escrito', async () => {
    const { user } = abrir()
    await user.click(await screen.findByRole('button', { name: 'Agregar usuario' }))
    await user.type(screen.getByLabelText('Nombre y apellido'), 'Otro Juan')
    await user.clear(screen.getByLabelText('Usuario para entrar'))
    await user.type(screen.getByLabelText('Usuario para entrar'), 'juan.perez')
    await user.click(screen.getByRole('button', { name: 'Crear usuario' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya existe el usuario "juan.perez". Elegí otro.')
    expect(screen.getByLabelText('Nombre y apellido')).toHaveValue('Otro Juan')
  })

  it('edita el nombre y el rol', async () => {
    const { user, usuarios } = abrir()
    const juan = await abrirA('Juan Pérez')
    await user.click(within(juan).getByRole('button', { name: 'Editar' }))
    await user.type(within(screen.getByRole('dialog', { name: 'Editar a Juan Pérez' })).getByLabelText('Nombre y apellido'), ' Díaz')
    await user.selectOptions(within(screen.getByRole('dialog', { name: 'Editar a Juan Pérez' })).getByLabelText('Qué puede hacer'), 'encargado')
    await user.click(within(screen.getByRole('dialog', { name: 'Editar a Juan Pérez' })).getByRole('button', { name: 'Guardar' }))
    expect(await tarjetaDe('Juan Pérez Díaz')).toHaveTextContent('Encargado de territorios')
    expect(usuarios.find((u) => u.id === 'u-juan')).toMatchObject({ nombre: 'Juan Pérez Díaz', rol: 'encargado' })
  })

  it('cambia la contraseña', async () => {
    const { user, invoke } = abrir()
    const juan = await abrirA('Juan Pérez')
    await user.click(within(juan).getByRole('button', { name: 'Cambiar contraseña' }))
    await user.clear(within(screen.getByRole('dialog', { name: 'Contraseña nueva para Juan Pérez' })).getByLabelText(/^Contraseña/))
    await user.type(within(screen.getByRole('dialog', { name: 'Contraseña nueva para Juan Pérez' })).getByLabelText(/^Contraseña/), 'nueva-clave')
    await user.click(within(screen.getByRole('dialog', { name: 'Contraseña nueva para Juan Pérez' })).getByRole('button', { name: 'Guardar contraseña' }))
    expect(await screen.findByRole('dialog', { name: 'Juan Pérez ya tiene contraseña nueva' })).toHaveTextContent('Contraseña: nueva-clave')
    expect(invoke).toHaveBeenCalledWith('usuarios', { body: { accion: 'contrasena', id: 'u-juan', contrasena: 'nueva-clave' } })
  })

  it('al desactivar avisa si le quedan salidas, y se puede volver a activar', async () => {
    const salida: Salida = {
      id: 1, fecha: hoyLocal(), hora: '09:00', conductor_id: 'u-juan', conductor: 'Juan Pérez', lugar: null, grupos: [], territorios: [],
    }
    const { user, usuarios } = abrir({ salidas: [salida, { ...salida, id: 2, cerrada: true }] })
    await user.click(within(await abrirA('Juan Pérez')).getByRole('button', { name: 'Desactivar' }))
    expect(await screen.findByText(/Tiene 1 salida por hacer/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sí, desactivar' }))
    const fuera = await screen.findByRole('region', { name: 'Desactivados' })
    const juan = await within(fuera).findByRole('listitem', { name: 'Juan Pérez' })
    expect(usuarios.find((u) => u.id === 'u-juan')?.activo).toBe(false)
    await user.click(within(juan).getByRole('button', { name: 'Ver a Juan Pérez' }))
    await user.click(within(juan).getByRole('button', { name: 'Volver a activar' }))
    expect(await within(screen.getByRole('region', { name: 'Activos' })).findByText('Juan Pérez')).toBeInTheDocument()
  })

  it('un encargado que no es administrador agrega y maneja solo a los conductores', async () => {
    const otra = { id: 'u-luz', nombre: 'Luz Vega', rol: 'encargado' }
    const { user, invoke } = abrir({ conductores: [{ ...personas[0], administrador: false }, personas[1], otra] })
    const luz = await tarjetaDe('Luz Vega')
    expect(within(luz).queryByRole('button')).not.toBeInTheDocument()
    await user.click(within(await abrirA('Juan Pérez')).getByRole('button', { name: 'Editar' }))
    expect(within(screen.getByRole('dialog', { name: 'Editar a Juan Pérez' })).queryByLabelText('Qué puede hacer')).not.toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog', { name: 'Editar a Juan Pérez' })).getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Agregar conductor' }))
    expect(screen.queryByLabelText('Qué puede hacer')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Nombre y apellido'), 'Marta Díaz')
    await user.click(screen.getByRole('button', { name: 'Crear conductor' }))
    await screen.findByRole('dialog', { name: 'Se creó el usuario de Marta Díaz' })
    expect(invoke).toHaveBeenCalledWith('usuarios', { body: expect.objectContaining({ accion: 'crear', rol: 'conductor' }) })
  })

  it('sin la función publicada avisa, y la lista se ve igual', async () => {
    abrir({ funcionUsuarios: false })
    expect(await screen.findByRole('note')).toHaveTextContent('falta activar la función usuarios')
    expect(screen.getByText('Juan Pérez')).toBeInTheDocument()
  })
})
