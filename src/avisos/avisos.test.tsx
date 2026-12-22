import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'
import type { Aviso } from './avisos'

const aviso = (id: number, tipo: Aviso['tipo'], mensaje: string, extra: Partial<Aviso> = {}): Aviso => ({
  id,
  tipo,
  mensaje,
  urgente: false,
  fecha: '2026-12-21T12:00:00Z',
  fecha_resolucion: null,
  territorio_id: null,
  numero: null,
  plazo_aviso_dias: null,
  pedido_id: null,
  ...extra,
})
const avisos = [
  aviso(1, 'sin_trabajar', 'El territorio 45 no se trabaja desde el 10/08/2026 (133 días).', { territorio_id: 450, numero: 45, plazo_aviso_dias: 120 }),
  aviso(2, 'personal_vencido', 'Marta Ruiz tiene el territorio 12 desde el 15/09/2026 (97 días).', { urgente: true, territorio_id: 120, numero: 12, plazo_aviso_dias: 120 }),
  aviso(3, 'pedido_extra', 'Juan Pérez pidió el territorio 2.', { pedido_id: 9 }),
]

function abrir(ruta: string, opciones: Parameters<typeof supabaseFalso>[0]) {
  const falso = supabaseFalso(opciones)
  render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={[ruta]}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return falso
}

describe('bandeja de avisos', () => {
  it('la campanita muestra cuántos hay al entrar y lleva a la bandeja', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir('/', { cuentas: [encargado], sesionDe: encargado.email, avisos })
    await user.click(await screen.findByRole('link', { name: 'Avisos: 3 pendientes' }))
    expect(await screen.findByRole('region', { name: 'Territorios sin trabajar' })).toHaveTextContent('El territorio 45 no se trabaja')
    expect(within(screen.getByRole('region', { name: 'Territorios personales' })).getByText('Urgente.')).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledWith('revisar_avisos')
  })

  it('al marcar uno como resuelto baja el número, y se puede volver atrás', async () => {
    const user = userEvent.setup()
    abrir('/avisos', { cuentas: [encargado], sesionDe: encargado.email, avisos })
    const zona = await screen.findByRole('region', { name: 'Territorios sin trabajar' })
    await user.click(within(zona).getByRole('button', { name: 'Marcar como resuelto' }))
    expect(await screen.findByRole('link', { name: 'Avisos: 2 pendientes' })).toBeInTheDocument()
    expect(screen.queryByText(/El territorio 45/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Resueltos' }))
    expect(await screen.findByText(/El territorio 45/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Volver a pendientes' }))
    expect(await screen.findByRole('link', { name: 'Avisos: 3 pendientes' })).toBeInTheDocument()
  })

  it('cambia el plazo de un territorio desde el aviso', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir('/avisos', { cuentas: [encargado], sesionDe: encargado.email, avisos })
    await user.selectOptions(await screen.findByLabelText('Avisar si pasa sin trabajarse'), '6 meses')
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith('cambiar_plazo_territorio', { p_territorio: 450, p_dias: 180 }))
  })

  it('un pedido se resuelve respondiéndolo', async () => {
    abrir('/avisos', { cuentas: [encargado], sesionDe: encargado.email, avisos: [avisos[2]] })
    expect(await screen.findByRole('link', { name: 'Responder' })).toHaveAttribute('href', '/pedidos')
    expect(screen.queryByRole('button', { name: 'Marcar como resuelto' })).not.toBeInTheDocument()
  })

  it('el conductor no tiene campanita ni bandeja', async () => {
    abrir('/avisos', { cuentas: [conductor], sesionDe: conductor.email, avisos })
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Mapa de territorios' })).toBeInTheDocument())
    expect(screen.queryByRole('link', { name: /Avisos/ })).not.toBeInTheDocument()
  })
})
