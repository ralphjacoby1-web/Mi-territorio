import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

// Leaflet necesita un navegador de verdad; acá alcanza con ver qué le llega al mapa.
vi.mock('../mapa/MapaTerritorios', () => ({
  MapaTerritorios: ({ territorios, enfocado }: { territorios: { numero: number }[]; enfocado: number | null }) => (
    <div data-testid="mapa" data-enfocado={enfocado ?? ''}>
      {territorios.map((t) => t.numero).join(',')}
    </div>
  ),
}))

const cuadrado = (x: number) => ({
  type: 'Polygon',
  coordinates: [[[x, -37.1], [x + 0.001, -37.1], [x + 0.001, -37.101], [x, -37.1]]],
})
const territorios = [
  { id: 1, numero: 1, nombre: null, tipo: null, limite: cuadrado(-56.89) },
  { id: 2, numero: 2, nombre: null, tipo: null, limite: cuadrado(-56.88) },
]

function abrir(opciones: Parameters<typeof supabaseFalso>[0]) {
  const falso = supabaseFalso(opciones)
  render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={['/mapa']}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return falso
}

describe('Mapa de territorios', () => {
  it('el encargado ve los territorios de su congregación', async () => {
    const { rpc } = abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    expect(await screen.findByText('2 territorios')).toBeInTheDocument()
    expect(screen.getByTestId('mapa')).toHaveTextContent('1,2')
    expect(rpc).toHaveBeenCalledWith('territorios_mapa')
  })

  it('el conductor también lo ve y puede buscar un territorio por número', async () => {
    abrir({ cuentas: [conductor], sesionDe: conductor.email, territorios })
    const user = userEvent.setup()
    await user.type(await screen.findByPlaceholderText('Número de territorio'), '2')
    await user.click(screen.getByRole('button', { name: 'Ver' }))
    expect(screen.getByTestId('mapa')).toHaveAttribute('data-enfocado', '2')
    expect(screen.getByText('2 territorios · viendo el 2')).toBeInTheDocument()
  })

  it('avisa si el número no existe', async () => {
    abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    const user = userEvent.setup()
    await user.type(await screen.findByPlaceholderText('Número de territorio'), '999')
    await user.click(screen.getByRole('button', { name: 'Ver' }))
    expect(screen.getByText('No hay un territorio 999.')).toBeInTheDocument()
  })

  it('sin territorios cargados lo dice', async () => {
    abrir({ cuentas: [encargado], sesionDe: encargado.email })
    expect(await screen.findByText('Tu congregación todavía no tiene territorios cargados.')).toBeInTheDocument()
  })
})
