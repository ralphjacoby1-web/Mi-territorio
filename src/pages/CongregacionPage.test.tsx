import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import { hoyLocal } from '../salidas/salidas'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

const personas = [
  { id: 'u-ana', nombre: 'Ana Gómez', rol: 'encargado' },
  { id: 'u-juan', nombre: 'Juan Pérez', rol: 'conductor', grupo_id: 1 },
  { id: 'u-pedro', nombre: 'Pedro Baja', rol: 'conductor', activo: false, grupo_id: 1 },
]
const grupos = [
  { id: 2, nombre: 'Grupo 10' },
  { id: 1, nombre: 'Grupo 2' },
]

function abrir(opciones: Parameters<typeof supabaseFalso>[0] = {}) {
  const falso = supabaseFalso({ cuentas: [encargado, conductor], sesionDe: encargado.email, conductores: personas, grupos, ...opciones })
  render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={['/congregacion']}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return { ...falso, user: userEvent.setup() }
}
const grupo = (name: string) => screen.findByRole('region', { name })

describe('panel de la congregación', () => {
  it('muestra los grupos en orden con sus conductores, sin los desactivados', async () => {
    abrir()
    expect(within(await grupo('Grupo 2')).getByRole('listitem', { name: 'Juan Pérez' })).toBeInTheDocument()
    expect(screen.queryByText('Pedro Baja')).not.toBeInTheDocument()
    expect(within(await grupo('Grupo 2')).getByText('1 persona')).toBeInTheDocument()
    expect(within(await grupo('Grupo 10')).getByText('Todavía no tiene conductores.')).toBeInTheDocument()
    expect(within(await grupo('Sin grupo')).getByRole('listitem', { name: 'Ana Gómez' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Grupo 2', 'Grupo 10', 'Sin grupo'])
  })

  it('cambia a alguien de grupo', async () => {
    const { user, usuarios } = abrir()
    await user.selectOptions(await screen.findByLabelText('Grupo de Juan Pérez'), 'Grupo 10')
    expect(await within(await grupo('Grupo 10')).findByRole('listitem', { name: 'Juan Pérez' })).toBeInTheDocument()
    expect(usuarios.find((u) => u.id === 'u-juan')?.grupo_id).toBe(2)
    await user.selectOptions(screen.getByLabelText('Grupo de Juan Pérez'), 'Sin grupo')
    expect(await within(await grupo('Sin grupo')).findByRole('listitem', { name: 'Juan Pérez' })).toBeInTheDocument()
  })

  it('agrega un grupo y le cambia el nombre, sin repetir', async () => {
    const { user } = abrir()
    await user.click(await screen.findByRole('button', { name: 'Agregar grupo' }))
    await user.type(screen.getByLabelText('Nombre del grupo'), 'Grupo 3')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(within(await grupo('Grupo 3')).getByRole('button', { name: 'Cambiar el nombre de Grupo 3' }))
    await user.clear(screen.getByLabelText('Nombre del grupo'))
    await user.type(screen.getByLabelText('Nombre del grupo'), 'Grupo 2')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay un grupo que se llama "Grupo 2".')
    await user.type(screen.getByLabelText('Nombre del grupo'), '0')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await grupo('Grupo 20')).toBeInTheDocument()
  })

  it('borra un grupo sin salidas; si tiene, explica por qué no', async () => {
    const { user } = abrir({
      salidas: [{ id: 1, fecha: hoyLocal(), hora: '09:00', conductor_id: 'u-juan', conductor: 'Juan Pérez', lugar: null, grupos: [grupos[0]], territorios: [] }],
    })
    await user.click(await screen.findByRole('button', { name: 'Borrar Grupo 10' }))
    await user.click(screen.getByRole('button', { name: 'Sí, borrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Este grupo está en salidas')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    await user.click(screen.getByRole('button', { name: 'Borrar Grupo 2' }))
    await user.click(screen.getByRole('button', { name: 'Sí, borrar' }))
    expect(await within(await grupo('Sin grupo')).findByRole('listitem', { name: 'Juan Pérez' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Grupo 2' })).not.toBeInTheDocument()
  })

  it('un conductor no entra', async () => {
    abrir({ sesionDe: conductor.email })
    expect(await screen.findByRole('link', { name: 'Mis salidas' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Congregación' })).not.toBeInTheDocument()
  })
})
