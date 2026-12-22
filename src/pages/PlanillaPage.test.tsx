import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import type { SalidaFija } from '../planilla/planilla'
import type { Salida } from '../salidas/salidas'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

vi.mock('../salidas/MapaSalida', () => ({ MapaSalida: () => <div data-testid="mapa-salida" /> }))

const limite = { type: 'Polygon', coordinates: [[[-56.86, -37.1], [-56.859, -37.1], [-56.859, -37.099], [-56.86, -37.099], [-56.86, -37.1]]] }
const territorios = [4, 5].map((n) => ({ id: n * 10, numero: n, nombre: null, tipo: null, limite }))
const conductores = [{ id: 'u-juan', nombre: 'Juan Pérez', rol: 'conductor' }]
const grupos = [
  { id: 1, nombre: 'Grupo 1' },
  { id: 2, nombre: 'Grupo 2' },
]
const lugares = [{ id: 7, nombre: 'Salón', direccion: null, lat: -37.1, lng: -56.86 }]
const fijas: SalidaFija[] = [
  { id: 1, dia: 1, hora: '18:00:00', toda_congregacion: false, por_telefono: false, grupos: [grupos[0]] },
  { id: 2, dia: 3, hora: '19:30:00', toda_congregacion: true, por_telefono: true, grupos: [] },
]
const salida: Salida = {
  id: 90,
  fecha: '2026-12-14',
  hora: '18:00:00',
  conductor_id: 'u-juan',
  conductor: 'Juan Pérez',
  lugar: lugares[0],
  grupos: [grupos[0]],
  territorios: [{ id: 40, numero: 4 }],
  semana_id: 1,
}

function abrir(opciones: Parameters<typeof supabaseFalso>[0] = {}, ruta = '/planilla?semana=2026-12-16') {
  const falso = supabaseFalso({ territorios, conductores, lugares, grupos, fijas, cuentas: [encargado], sesionDe: encargado.email, ...opciones })
  const resultado = render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={[ruta]}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return { ...falso, ...resultado }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 16, 12) })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ nombres: ['Ayacucho', 'Mons'], calles: [], esquinas: [[0, 1, -5686000, -3710000]] }),
    })),
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Planilla', () => {
  it('llega hasta la semana pasada: las más viejas se abren en Reportes', async () => {
    const user = userEvent.setup()
    abrir({ semanas: [{ id: 1, lunes: '2026-12-07' }, { id: 2, lunes: '2026-11-30' }], salidas: [{ ...salida, fecha: '2026-12-07' }] })
    await user.click(await screen.findByRole('button', { name: 'Semana anterior' }))
    expect(await screen.findByRole('table', { name: /DEL 7 AL 13 DE DICIEMBRE/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Semana anterior' })).toBeDisabled()
  })

  it('la dirección de una semana vieja lleva a su planilla en Reportes', async () => {
    abrir({ semanas: [{ id: 2, lunes: '2026-11-30' }], salidas: [{ ...salida, id: 80, fecha: '2026-11-30', semana_id: 2 }] }, '/planilla?semana=2026-12-02')
    const ventana = await screen.findByRole('dialog', { name: 'Semana del 30 de noviembre al 6 de diciembre' })
    expect(await within(ventana).findByRole('table')).toBeInTheDocument()
    expect(within(ventana).getByRole('button', { name: 'Bajar JPG' })).toBeInTheDocument()
    expect(within(ventana).queryByRole('link', { name: 'Abrir en Planilla' })).not.toBeInTheDocument()
  })

  it('no deja crear la semana hasta que están todas las salidas, y después la planilla se llena sola', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir()
    expect(await screen.findByText('0 de 2 salidas completas.')).toBeInTheDocument()
    // Un día a la vez: el lunes muestra solo lo suyo.
    const lunes = screen.getByRole('article')
    await user.selectOptions(within(lunes).getByLabelText('Conductor'), 'u-juan')
    await user.type(within(lunes).getByLabelText('Territorios'), '4-5')
    // La esquina recomendada sale de las calles de los territorios y se guarda como lugar.
    await user.selectOptions(within(lunes).getByLabelText('Lugar de encuentro'), await within(lunes).findByRole('option', { name: 'Ayacucho y Mons' }))
    expect(rpc).toHaveBeenCalledWith('guardar_lugar_encuentro', expect.objectContaining({ p_nombre: 'Ayacucho y Mons' }))
    expect(await screen.findByRole('button', { name: 'Lunes, completo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Crear la semana' })).not.toBeInTheDocument()

    // El martes no tiene salidas: sigue directo con el miércoles.
    await user.click(screen.getByRole('button', { name: 'Seguir con el miércoles' }))
    await user.selectOptions(screen.getByLabelText('Conductor'), 'u-juan')
    expect(screen.getByText('Las 2 salidas están completas.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Crear la semana' }))

    const tabla = await screen.findByRole('table', { name: 'PROGRAMA DE PREDICACIÓN DEL 14 AL 20 DE DICIEMBRE' })
    expect(within(tabla).getByRole('row', { name: 'Lunes 18:00 Ayacucho y Mons Juan Pérez 1 4-5' })).toBeInTheDocument()
    expect(within(tabla).getByRole('row', { name: 'Miércoles 19:30 Zoom Juan Pérez Cong Teléfono' })).toBeInTheDocument()
  })

  it('un territorio personal no entra en la semana', async () => {
    const user = userEvent.setup()
    abrir({ personales: [{ territorio_id: 50, numero: 5, publicador: 'Marta Ruiz', fecha_entrega: '2026-12-01', fecha_devolucion: null }] })
    const lunes = await screen.findByRole('article')
    await user.type(within(lunes).getByLabelText('Territorios'), '5')
    expect(within(lunes).getByRole('alert')).toHaveTextContent('El 5 es el territorio personal de Marta Ruiz: está bloqueado para las salidas.')
    expect(within(lunes).getByText(/^Todavía falta.*los territorios/)).toBeInTheDocument()
    await user.clear(within(lunes).getByLabelText('Territorios'))
    await user.type(within(lunes).getByLabelText('Territorios'), '4')
    expect(within(lunes).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('la primera vez se cargan los horarios ahí mismo, día por día', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir({ fijas: [] })
    await user.click(await screen.findByRole('button', { name: /Agregar un horario al lunes/ }))
    const form = screen.getByRole('form', { name: 'Horario nuevo' })
    await user.type(within(form).getByLabelText('¿A qué hora?'), '18:00')
    await user.click(within(form).getByRole('button', { name: 'Grupo 1' }))
    await user.click(within(form).getByRole('button', { name: 'Agregar horario' }))
    expect(rpc).toHaveBeenCalledWith('guardar_salida_fija', { p_id: null, p_dia: 1, p_hora: '18:00', p_toda: false, p_telefono: false, p_grupos: [1] })
    expect(await screen.findByRole('heading', { name: '18:00, grupo 1' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Seguir con el martes' }))
    expect(screen.getByText(/Este día no tiene salidas/)).toBeInTheDocument()
  })

  it('sin grupos todavía, se crean al cargar el horario', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir({ fijas: [], grupos: [] })
    await user.click(await screen.findByRole('button', { name: /Agregar un horario al lunes/ }))
    const form = screen.getByRole('form', { name: 'Horario nuevo' })
    await user.type(within(form).getByLabelText('¿A qué hora?'), '18:00')
    await user.click(within(form).getByRole('button', { name: 'Grupo nuevo' }))
    // Enter agrega el grupo; no manda el horario.
    await user.type(within(form).getByLabelText('Nombre del grupo nuevo'), 'Grupo 1{Enter}')
    expect(await within(form).findByRole('button', { name: 'Grupo 1' })).toHaveAttribute('aria-pressed', 'true')
    expect(rpc).not.toHaveBeenCalledWith('guardar_salida_fija', expect.anything())
    await user.click(within(form).getByRole('button', { name: 'Agregar horario' }))
    expect(rpc).toHaveBeenCalledWith('guardar_salida_fija', expect.objectContaining({ p_grupos: [500] }))
    expect(await screen.findByRole('heading', { name: '18:00, grupo 1' })).toBeInTheDocument()

    // Y queda para elegir en los horarios fijos.
    await user.click(screen.getByRole('tab', { name: 'Horarios fijos' }))
    await user.click(screen.getByRole('button', { name: 'Agregar horario' }))
    expect(screen.getByRole('button', { name: 'Grupo 1' })).toBeInTheDocument()
  })

  it('filtra por grupo', async () => {
    const user = userEvent.setup()
    abrir({ semanas: [{ id: 1, lunes: '2026-12-14' }], salidas: [salida, { ...salida, id: 91, grupos: [grupos[1]], hora: '19:00:00' }] })
    await user.selectOptions(await screen.findByLabelText('Grupo'), '2')
    expect(screen.getByRole('table', { name: /GRUPO 2$/ })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('si a una salida le falta algo no saca la planilla', async () => {
    abrir({ semanas: [{ id: 1, lunes: '2026-12-14' }], salidas: [{ ...salida, lugar: null }] })
    expect(await screen.findByRole('alert')).toHaveTextContent('hay salidas incompletas')
    const incompleta = (await screen.findByText('Lunes a las 18:00')).closest('li')
    expect(incompleta).toHaveTextContent('Juan Pérez: falta el lugar de encuentro')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('una salida suelta sin completar no frena la planilla: queda afuera y avisa', async () => {
    abrir({ semanas: [{ id: 1, lunes: '2026-12-14' }], salidas: [salida, { ...salida, id: 95, semana_id: null, territorios: [] }] })
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(2)
    expect(screen.getByText(/No aparece 1 salida suelta/)).toBeInTheDocument()
  })

  it('cambia el horario de esa semana sin tocar el fijo', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir({ semanas: [{ id: 1, lunes: '2026-12-14' }], salidas: [salida] })
    await user.click(await screen.findByRole('button', { name: 'Cambiar la semana' }))
    await user.click(screen.getByRole('button', { name: 'Cambiar hora o grupos' }))
    await user.clear(screen.getByLabelText('Hora de esta semana'))
    await user.type(screen.getByLabelText('Hora de esta semana'), '17:00')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('row', { name: /Lunes 17:00/ })).toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalledWith('guardar_salida_fija', expect.anything())
  })

  it('cambia un horario fijo', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir()
    await user.click(await screen.findByRole('tab', { name: 'Horarios fijos' }))
    await user.click(within(screen.getByRole('region', { name: 'Lunes' })).getByRole('button', { name: 'Cambiar' }))
    await user.clear(screen.getByLabelText('Hora'))
    await user.type(screen.getByLabelText('Hora'), '18:30')
    await user.click(screen.getByRole('button', { name: 'Guardar horario' }))
    expect(rpc).toHaveBeenCalledWith('guardar_salida_fija', { p_id: 1, p_dia: 1, p_hora: '18:30', p_toda: false, p_telefono: false, p_grupos: [1] })
    expect(await screen.findByText('18:30')).toBeInTheDocument()
  })

  it('una salida de la semana se cambia desde la planilla, no suelta', async () => {
    abrir({ salidas: [{ ...salida, fecha: '2999-01-02' }] }, '/salidas')
    await userEvent.click(await screen.findByRole('tab', { name: 'Próximas' }))
    await userEvent.click(screen.getByRole('button', { name: /Juan Pérez/ }))
    expect(await screen.findByRole('link', { name: 'Cambiar en la planilla' })).toHaveAttribute('href', '/planilla?semana=2999-01-02')
    expect(screen.queryByRole('button', { name: 'Borrar' })).not.toBeInTheDocument()
  })

  it('avisa antes de crear la semana si un territorio se repite o se trabajó la semana anterior', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir({ fijas: [fijas[0]], salidas: [{ ...salida, fecha: '2026-12-09', semana_id: null }] })
    await user.selectOptions(await screen.findByLabelText('Conductor'), 'u-juan')
    await user.type(screen.getByLabelText('Territorios'), '4')
    expect(await screen.findByText(/^El 4 .*miércoles 9\/12 a la tarde/)).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Lugar de encuentro'), '7')
    await user.click(screen.getByRole('button', { name: 'Crear la semana' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Lunes 18:00: El 4')
    expect(rpc).not.toHaveBeenCalledWith('guardar_semana', expect.anything())

    await user.click(screen.getByRole('button', { name: 'Usar el 5 en lugar del 4' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Territorios')).toHaveValue('5')
    await user.click(screen.getByRole('button', { name: 'Crear la semana' }))
    expect(await screen.findByRole('row', { name: /Lunes 18:00 .* 5$/ })).toBeInTheDocument()
  })

  it('el conductor no entra', async () => {
    abrir({ cuentas: [conductor], sesionDe: conductor.email })
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Mapa de territorios' })).toBeInTheDocument())
  })
})
