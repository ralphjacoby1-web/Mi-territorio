import { act, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import type { Uso } from '../historial/historial'
import type { Territorio } from '../mapa/territorios'
import { hoyLocal, type Salida } from '../salidas/salidas'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'
import { textoCercania } from '../mapa/cercania'
import { sugerencias, type Pedido } from './pedidos'

vi.mock('../salidas/MapaSalida', () => ({ MapaSalida: () => null }))

/** Cuadrados de unos 90 m de lado, uno al lado del otro. */
const territorio = (numero: number, lugar: number, extra: Partial<Territorio> = {}): Territorio => ({
  id: numero * 10,
  numero,
  nombre: null,
  tipo: null,
  limite: {
    type: 'Polygon',
    coordinates: [[[lugar, 0], [lugar + 1, 0], [lugar + 1, 1], [lugar, 1], [lugar, 0]].map(([x, y]) => [-56.9 + x * 0.001, -37.1 + y * 0.001])],
  },
  ...extra,
})
const salida: Salida = {
  id: 1,
  fecha: hoyLocal(),
  hora: '09:30:00',
  conductor_id: 'u-juan',
  conductor: 'Juan Pérez',
  lugar: null,
  grupos: [],
  territorios: [{ id: 10, numero: 1 }],
}
const pedido: Pedido = {
  id: 9,
  salida_id: 1,
  fecha: salida.fecha,
  hora: salida.hora,
  conductor: salida.conductor,
  territorio_id: 20,
  numero: 2,
  estado: 'pendiente',
  motivo_rechazo: null,
  fecha_pedido: new Date().toISOString(),
  fecha_resolucion: null,
}

describe('sugerencias de territorio extra', () => {
  const numeros = (s: Salida, ts: Territorio[], usos: Uso[] = [], excluidos: number[] = []) => sugerencias(s, ts, usos, excluidos).map((x) => x.territorio.numero)

  it('primero los que están al lado y, entre esos, el que hace más que no se trabaja', () => {
    const lista = [territorio(1, 5), territorio(2, 9), territorio(3, 6, { ultima_vez: '2026-10-01' }), territorio(4, 4, { ultima_vez: '2026-07-01' })]
    expect(numeros(salida, lista)).toEqual([4, 3, 2])
    expect(textoCercania(sugerencias(salida, lista, [], [])[0].metros)).toBe('al lado')
    expect(textoCercania(sugerencias(salida, lista, [], [])[2].metros)).toBe('a 300 m')
  })

  it('saca los excluidos y los trabajados hace poco', () => {
    const lista = [territorio(1, 5), territorio(2, 6), territorio(3, 7), territorio(4, 8)]
    const usos = [{ fecha: salida.fecha, hora: '17:00', conductor: 'Luis', territorios: [2] }]
    expect(numeros(salida, lista, usos, [3])).toEqual([4])
  })

  it('una salida sin territorios usa el lugar de encuentro', () => {
    const lista = [territorio(1, 0), territorio(2, 9)]
    const lugar = { id: 1, nombre: 'Salón', direccion: null, lat: -37.0995, lng: -56.8885 }
    expect(numeros({ ...salida, territorios: [], lugar }, lista)).toEqual([2, 1])
  })
})

function abrir(ruta: string, opciones: Parameters<typeof supabaseFalso>[0]) {
  const falso = supabaseFalso({ salidas: [salida], territorios: [1, 2, 3, 4].map((n) => territorio(n, n)), ...opciones })
  render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={[ruta]}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return falso
}

describe('pedir territorio extra (conductor)', () => {
  afterEach(() => vi.useRealTimers())

  it('pide uno de los sugeridos, sin los entregados, y lo puede cancelar', async () => {
    const user = userEvent.setup()
    const { rpc, pedidos } = abrir('/mis-salidas', { cuentas: [conductor], sesionDe: conductor.email, entregados: [30] })
    await user.click(await screen.findByRole('button', { name: 'Pedir otro territorio' }))
    expect(await screen.findByRole('button', { name: 'Pedir el 4' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pedir el 3' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Pedir el 2' }))
    expect(rpc).toHaveBeenCalledWith('pedir_territorio_extra', { p_salida: 1, p_numero: 2 })
    expect(await screen.findByText('Esperando respuesta')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancelar el pedido del 2' }))
    await vi.waitFor(() => expect(screen.queryByText('Esperando respuesta')).not.toBeInTheDocument())
    expect(pedidos).toHaveLength(0)
  })

  it('muestra el error de la base si el número no existe', async () => {
    const user = userEvent.setup()
    abrir('/mis-salidas', { cuentas: [conductor], sesionDe: conductor.email })
    await user.click(await screen.findByRole('button', { name: 'Pedir otro territorio' }))
    await user.type(await screen.findByLabelText('Otro número'), '99')
    await user.click(screen.getByRole('button', { name: 'Pedir' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay un territorio 99.')
  })

  it('cuando se lo aprueban, aparece solo en la salida', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { client } = abrir('/mis-salidas', { cuentas: [conductor], sesionDe: conductor.email, pedidos: [pedido] })
    await screen.findByText('Esperando respuesta')
    await client.rpc('responder_pedido_extra', { p_id: 9, p_aprobar: true })
    await act(() => vi.advanceTimersByTimeAsync(31_000))
    expect(await screen.findByText('Aprobado')).toBeInTheDocument()
    expect(await screen.findByText('1 y 2')).toBeInTheDocument()
  })
})

describe('responder pedidos (encargado)', () => {
  it('aprueba un pedido y avisa si el territorio se usa en otra salida cercana', async () => {
    const user = userEvent.setup()
    const { salidas } = abrir('/pedidos', {
      cuentas: [encargado],
      sesionDe: encargado.email,
      pedidos: [pedido],
      salidas: [salida, { ...salida, id: 2, hora: '17:00:00', conductor: 'Luis Díaz', territorios: [{ id: 20, numero: 2 }] }],
    })
    const tarjeta = await screen.findByRole('article', { name: 'Pedido del territorio 2' })
    expect(within(tarjeta).getByText('El 2 ya está en la salida de las 17:00 de Luis Díaz.')).toBeInTheDocument()
    await user.click(within(tarjeta).getByRole('button', { name: 'Aprobar' }))
    expect(await screen.findByText('Listo: el 2 se sumó a la salida de Juan Pérez.')).toBeInTheDocument()
    expect(salidas[0].territorios.map((t) => t.numero)).toEqual([1, 2])
    expect(screen.getByText('No hay pedidos para responder.')).toBeInTheDocument()
  })

  it('rechaza con un motivo', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir('/pedidos', { cuentas: [encargado], sesionDe: encargado.email, pedidos: [pedido] })
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }))
    await user.type(screen.getByLabelText('Motivo (si querés)'), 'Lo tiene otro grupo')
    await user.click(screen.getByRole('button', { name: 'Rechazar el pedido' }))
    expect(rpc).toHaveBeenCalledWith('responder_pedido_extra', { p_id: 9, p_aprobar: false, p_motivo: 'Lo tiene otro grupo' })
    expect(await screen.findByText(/^Rechazado para el .*: Lo tiene otro grupo$/)).toBeInTheDocument()
  })

  it('el conductor no entra a la pantalla de pedidos', async () => {
    abrir('/pedidos', { cuentas: [conductor], sesionDe: conductor.email })
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Mapa de territorios' })).toBeInTheDocument())
  })
})
