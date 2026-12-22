import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import type { Salida } from '../salidas/salidas'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

const limite = { type: 'Polygon', coordinates: [[[-56.86, -37.1], [-56.859, -37.1], [-56.859, -37.099], [-56.86, -37.1]]] }
const territorios = [4, 5].map((n) => ({ id: n * 10, numero: n, nombre: null, tipo: null, limite }))
const grupos = [{ id: 1, nombre: 'Grupo 1' }]
const salida: Salida = {
  id: 90,
  fecha: '2026-11-30',
  hora: '18:00:00',
  conductor_id: 'u-juan',
  conductor: 'Juan Pérez',
  lugar: { id: 7, nombre: 'Salón', direccion: null, lat: -37.1, lng: -56.86 },
  grupos,
  territorios: [{ id: 40, numero: 4 }],
  semana_id: 1,
  cerrada: true,
}
const salidas = [salida, { ...salida, id: 91, fecha: '2026-12-08', conductor: 'Maxi Ruiz', semana_id: 2, cerrada: false, territorios: [{ id: 50, numero: 5 }] }]
const semanas = [
  { id: 1, lunes: '2026-11-30' },
  { id: 2, lunes: '2026-12-07' },
]
const personales = [{ territorio_id: 40, numero: 4, publicador_id: 1, publicador: 'Marta Gil', fecha_entrega: '2026-05-03', fecha_devolucion: '2026-08-01' }]

function abrir(ruta: string, opciones: Parameters<typeof supabaseFalso>[0] = {}) {
  const falso = supabaseFalso({ territorios, grupos, salidas, semanas, personales, cuentas: [encargado], sesionDe: encargado.email, ...opciones })
  render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={[ruta]}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 22, 12) })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ nombres: [], calles: [], esquinas: [] }) })))
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Reportes', () => {
  it('muestra el año y un mes lleva a su historial', async () => {
    const user = userEvent.setup()
    abrir('/reportes')
    expect(await screen.findByText(/de 2 territorios se trabajaron este año/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Noviembre: 1 territorio hecho/ }))
    const tabla = await screen.findByRole('table', { name: 'Historial' })
    expect(within(tabla).getAllByRole('row')).toHaveLength(2)
    expect(within(tabla).getByRole('cell', { name: 'Juan Pérez' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar los filtros' }))
    expect(within(screen.getByRole('table', { name: 'Historial' })).getAllByRole('row')).toHaveLength(3)
  })

  it('las barras y las listas filtran la misma tabla', async () => {
    const user = userEvent.setup()
    abrir('/reportes?ver=historial')
    const barra = await screen.findByRole('button', { name: 'Maxi Ruiz: 1' })
    await user.click(barra)
    expect(screen.getByLabelText('Conductor')).toHaveValue('Maxi Ruiz')
    expect(screen.getByRole('status')).toHaveTextContent('1 territorio trabajado')
    await user.click(barra)
    await user.type(screen.getByLabelText('Territorio'), '4')
    expect(within(screen.getByRole('table')).getByRole('cell', { name: 'Juan Pérez' })).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'Maxi Ruiz' })).not.toBeInTheDocument()
  })

  it('el historial de territorios personales dice quién lo tuvo', async () => {
    const user = userEvent.setup()
    abrir('/reportes?ver=historial')
    await user.click(await screen.findByRole('button', { name: 'Territorios personales' }))
    expect(screen.getByRole('row', { name: '4 Marta Gil 3/5/2026 1/8/2026' })).toBeInTheDocument()
  })

  it('ordena las planillas por mes y abre una', async () => {
    const user = userEvent.setup()
    abrir('/reportes?ver=planillas')
    expect(await screen.findByRole('region', { name: 'Noviembre de 2026' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Diciembre de 2026' })).getByText('1 salida · 1 sin cerrar')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^30 de noviembre al 6 de diciembre/ }))
    const ventana = await screen.findByRole('dialog', { name: 'Semana del 30 de noviembre al 6 de diciembre' })
    expect(await within(ventana).findByRole('row', { name: /Lunes 18:00 Salón Juan Pérez 1 4/ })).toBeInTheDocument()
    await user.click(within(ventana).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog', { name: /Semana del/ })).not.toBeInTheDocument()
  })

  it('el conductor no entra', async () => {
    abrir('/reportes', { cuentas: [conductor], sesionDe: conductor.email })
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Mapa de territorios' })).toBeInTheDocument())
  })
})
