import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import { hoyLocal, type Salida } from '../salidas/salidas'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

// Leaflet necesita un navegador de verdad: el mapa se reemplaza por botones que simulan los toques.
vi.mock('../salidas/MapaSalida', () => ({
  MapaSalida: ({
    territorios,
    seleccionados,
    ocupados = [],
    personales = [],
    onTocarTerritorio,
    marcandoPunto,
    onMarcarPunto,
    lugarElegido,
  }: {
    territorios: { numero: number }[]
    seleccionados: number[]
    ocupados?: number[]
    personales?: { numero: number }[]
    onTocarTerritorio?: (n: number) => void
    marcandoPunto?: boolean
    onMarcarPunto?: (lat: number, lng: number) => void
    lugarElegido?: number | null
  }) => (
    <div>
      <div data-testid="mapa-salida" data-elegidos={seleccionados.join(',')} data-ocupados={ocupados.join(',')} data-personales={personales.map((p) => p.numero).join(',')} data-lugar={lugarElegido ?? ''} />
      {onTocarTerritorio &&
        territorios.map((t) => (
          <button key={t.numero} type="button" onClick={() => onTocarTerritorio(t.numero)}>
            Tocar el {t.numero}
          </button>
        ))}
      {marcandoPunto && (
        <button type="button" onClick={() => onMarcarPunto?.(-37.1, -56.85)}>
          Tocar el mapa
        </button>
      )}
    </div>
  ),
}))

const cuadrado = (x: number) => ({
  type: 'Polygon',
  coordinates: [[[x, -37.1], [x + 0.001, -37.1], [x + 0.001, -37.101], [x, -37.1]]],
})
const territorios = [1, 2, 3].map((n) => ({ id: n * 10, numero: n, nombre: null, tipo: null, limite: cuadrado(-56.9 + n / 100) }))

const hoy = hoyLocal()
const otroDia = hoyLocal(new Date(Date.now() + 5 * 86_400_000))
const conductores = [
  { id: 'u-juan', nombre: 'Juan Pérez', rol: 'conductor' },
  { id: 'u-luis', nombre: 'Luis Díaz', rol: 'conductor' },
]
const lugares = [{ id: 7, nombre: 'Salón', direccion: 'Av. Bunge 100', lat: -37.1, lng: -56.86 }]
const grupos = [
  { id: 1, nombre: 'Grupo 1' },
  { id: 2, nombre: 'Grupo 2' },
]
const salidaDeLuis: Salida = {
  id: 1,
  fecha: hoy,
  hora: '09:30:00',
  conductor_id: 'u-luis',
  conductor: 'Luis Díaz',
  lugar: lugares[0],
  grupos: [grupos[0]],
  territorios: [{ id: 30, numero: 3 }],
}
const salidaDeJuan: Salida = { ...salidaDeLuis, id: 2, fecha: otroDia, hora: '17:00:00', conductor_id: 'u-juan', conductor: 'Juan Pérez', territorios: [{ id: 10, numero: 1 }] }

function abrir(ruta: string, opciones: Parameters<typeof supabaseFalso>[0]) {
  const falso = supabaseFalso({ territorios, conductores, lugares, grupos, ...opciones })
  const resultado = render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={[ruta]}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return { ...falso, ...resultado }
}

/** Una salida de hoy de Juan todavía sin territorios, armada antes de que fueran siempre por semana. */
const vaciaDeJuan: Salida = { ...salidaDeJuan, fecha: hoy, territorios: [] }

/** De las de hoy hay una abierta y las demás son renglones: abre la que se pide y toca "Cambiar". */
async function abrirCambiar(user: ReturnType<typeof userEvent.setup>, cual: string) {
  if (!(await screen.findByRole('article')).textContent?.includes(cual)) await user.click(screen.getByRole('button', { name: new RegExp(cual) }))
  expect(screen.getByRole('article')).toHaveTextContent(cual)
  await user.click(within(screen.getByRole('article')).getByRole('button', { name: 'Cambiar' }))
}

describe('Salidas (encargado)', () => {
  it('muestra las de hoy con la primera abierta, y las de las semanas que vienen por día', async () => {
    const user = userEvent.setup()
    const enUnaSemana = hoyLocal(new Date(Date.now() + 7 * 86_400_000))
    abrir('/salidas', { cuentas: [encargado], sesionDe: encargado.email, salidas: [salidaDeLuis, { ...salidaDeJuan, fecha: hoy }, { ...salidaDeJuan, id: 3, hora: '10:00:00', fecha: enUnaSemana }] })
    const deHoy = await screen.findByRole('region', { name: /^Hoy/ })
    expect(within(deHoy).getByRole('article')).toHaveTextContent('9:30, Luis DíazSalón, con el grupo 1')
    await user.click(within(deHoy).getByRole('button', { name: /^17:00.*Juan Pérez/ }))
    expect(within(deHoy).getByRole('article')).toHaveTextContent('17:00, Juan Pérez')
    expect(within(deHoy).getByRole('button', { name: /^9:30.*Luis Díaz/ })).toBeInTheDocument()
    expect(screen.queryByText('10:00')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Próximas' }))
    expect(screen.queryByText(/Luis Díaz/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^10:00.*Juan Pérez/ }))
    expect(screen.getByRole('article')).toHaveTextContent('10:00, Juan Pérez')
  })

  it('las salidas nuevas se crean solo por semana', async () => {
    abrir('/salidas', { cuentas: [encargado], sesionDe: encargado.email, salidas: [salidaDeLuis] })
    expect(await screen.findByRole('link', { name: /^Armar la semana del / })).toHaveAttribute('href', expect.stringMatching(/^\/planilla\?semana=/))
    expect(screen.queryByRole('button', { name: /suelta|nueva/i })).not.toBeInTheDocument()
  })

  it('cambia una salida: hora, conductor, grupos, lugar nuevo marcado en el mapa y territorios tocados', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir('/salidas', { cuentas: [encargado], sesionDe: encargado.email, salidas: [salidaDeLuis, { ...vaciaDeJuan, conductor_id: 'u-luis', conductor: 'Luis Díaz', grupos: [] }] })
    await abrirCambiar(user, '17:00')

    const form = screen.getByRole('form', { name: 'Cambiar la salida' })
    await user.clear(within(form).getByLabelText('Hora'))
    await user.type(within(form).getByLabelText('Hora'), '10:00')
    await user.selectOptions(within(form).getByLabelText('Conductor'), 'u-juan')
    await user.click(within(form).getByRole('button', { name: 'Grupo 2' }))

    await user.click(within(form).getByRole('button', { name: 'Marcar un lugar nuevo en el mapa' }))
    await user.click(screen.getByRole('button', { name: 'Tocar el mapa' }))
    await user.type(within(form).getByLabelText('Nombre del lugar'), 'Plaza Central')
    await user.click(within(form).getByRole('button', { name: 'Guardar lugar' }))
    expect(rpc).toHaveBeenCalledWith('guardar_lugar_encuentro', expect.objectContaining({ p_nombre: 'Plaza Central', p_lat: -37.1, p_lng: -56.85 }))

    await user.click(screen.getByRole('button', { name: 'Tocar el 1' }))
    await user.click(screen.getByRole('button', { name: 'Tocar el 2' }))
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-elegidos', '1,2')
    // El 3 ya está en la salida de Luis de hoy.
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-ocupados', '3')

    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }))
    expect(rpc).toHaveBeenCalledWith(
      'guardar_salida',
      expect.objectContaining({ p_id: 2, p_fecha: hoy, p_hora: '10:00', p_conductor: 'u-juan', p_grupos: [2], p_territorios: [10, 20] }),
    )
    expect(await screen.findByText('Se guardaron los cambios.')).toBeInTheDocument()
    expect(screen.getByRole('article')).toHaveTextContent('10:00, Juan PérezPlaza Central, con el grupo 2')
    expect(screen.getByRole('button', { name: /Luis Díaz/ })).toBeInTheDocument()
  })

  it('pide el conductor antes de guardar', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir('/salidas', { cuentas: [encargado], sesionDe: encargado.email, salidas: [vaciaDeJuan] })
    await abrirCambiar(user, 'Juan Pérez')
    await user.selectOptions(screen.getByLabelText('Conductor'), '')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Elegí quién conduce la salida.')
    expect(rpc).not.toHaveBeenCalledWith('guardar_salida', expect.anything())
  })

  it('avisa si un territorio ya está en otra salida ese día, y no deja elegir uno personal', async () => {
    const user = userEvent.setup()
    const { salidas } = abrir('/salidas', {
      cuentas: [encargado],
      sesionDe: encargado.email,
      salidas: [salidaDeLuis],
      personales: [{ territorio_id: 20, numero: 2, publicador: 'Marta', fecha_entrega: hoy, fecha_devolucion: null }],
    })
    salidas.push(vaciaDeJuan)
    await abrirCambiar(user, 'Juan Pérez')
    await user.click(screen.getByRole('button', { name: 'Tocar el 3' }))
    await user.click(screen.getByRole('button', { name: 'Tocar el 2' }))
    expect(screen.getByText('El 3 ya está en la salida de las 09:30 de Luis Díaz.')).toBeInTheDocument()
    const bloqueado = 'El 2 es el territorio personal de Marta: está bloqueado para las salidas.'
    expect(screen.getByRole('alert')).toHaveTextContent(bloqueado)
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-elegidos', '3')
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-personales', '2')
    await user.click(screen.getByRole('button', { name: 'Sacar el territorio 3' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Número de territorio'), '2')
    await user.click(screen.getByRole('button', { name: 'Sumar' }))
    expect(screen.getByRole('alert')).toHaveTextContent(bloqueado)
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-elegidos', '')
  })

  it('cambia una salida: saca un territorio y suma otro por número', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir('/salidas', { cuentas: [encargado], sesionDe: encargado.email, salidas: [salidaDeLuis] })
    await user.click(await screen.findByRole('button', { name: 'Cambiar' }))
    const form = screen.getByRole('form', { name: 'Cambiar la salida' })
    expect(within(form).getByLabelText('Conductor')).toHaveValue('u-luis')
    expect(within(form).getByLabelText('Lugar de encuentro')).toHaveValue('7')
    await user.click(within(form).getByRole('button', { name: 'Sacar el territorio 3' }))
    await user.type(within(form).getByLabelText('Número de territorio'), '1')
    await user.click(within(form).getByRole('button', { name: 'Sumar' }))
    await user.click(within(form).getByRole('button', { name: 'Guardar cambios' }))
    expect(rpc).toHaveBeenCalledWith('guardar_salida', expect.objectContaining({ p_id: 1, p_lugar: 7, p_grupos: [1], p_territorios: [10] }))
    expect(await screen.findByText('Se guardaron los cambios.')).toBeInTheDocument()
  })

  it('avisa si un territorio se trabajó hace poco, recomienda otro y pide confirmar sin bloquear', async () => {
    const user = userEvent.setup()
    const hace3 = { ...salidaDeLuis, fecha: hoyLocal(new Date(Date.now() - 3 * 86_400_000)) }
    const { rpc } = abrir('/salidas', { cuentas: [encargado], sesionDe: encargado.email, salidas: [hace3, vaciaDeJuan] })
    await abrirCambiar(user, 'Juan Pérez')
    await user.click(screen.getByRole('button', { name: 'Tocar el 3' }))
    expect(screen.getByText(/^El 3 se trabajó el .* 3 días antes \(salida de Luis Díaz\)\.$/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(rpc).not.toHaveBeenCalledWith('guardar_salida', expect.anything())
    const pregunta = screen.getByRole('alertdialog')
    await user.click(within(pregunta).getByRole('button', { name: 'Revisar' }))
    await user.click(screen.getByRole('button', { name: 'Usar el 2 en lugar del 3' }))
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-elegidos', '2')

    await user.click(screen.getByRole('button', { name: 'Tocar el 3' }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await user.click(screen.getByRole('button', { name: 'Sí, guardar igual' }))
    expect(rpc).toHaveBeenCalledWith('guardar_salida', expect.objectContaining({ p_territorios: [20, 30] }))
    expect(await screen.findByText('Se guardaron los cambios.')).toBeInTheDocument()
  })

  it('el encargado cierra una salida que quedó abierta y la puede reabrir', async () => {
    const user = userEvent.setup()
    const { salidas } = abrir('/salidas', {
      cuentas: [encargado],
      sesionDe: encargado.email,
      salidas: [{ ...salidaDeLuis, fecha: hoyLocal(new Date(Date.now() - 86_400_000)) }],
    })
    await user.click(await screen.findByText(/Falta cerrar 1 salida/))
    await user.click(screen.getByRole('button', { name: /Luis Díaz/ }))
    await user.click(screen.getByRole('button', { name: 'Cerrar salida' }))
    await user.click(screen.getByRole('button', { name: 'Guardar y cerrar' }))
    await vi.waitFor(() => expect(screen.queryByText(/Falta cerrar/)).not.toBeInTheDocument())
    expect(salidas[0].cerrada).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Ver las que ya pasaron' }))
    expect(await screen.findByText('Cerrada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cambiar' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reabrir' }))
    expect(await screen.findByRole('button', { name: 'Cerrar salida' })).toBeInTheDocument()
  })

  it('borra una salida después de confirmar', async () => {
    const user = userEvent.setup()
    const { salidas } = abrir('/salidas', { cuentas: [encargado], sesionDe: encargado.email, salidas: [salidaDeLuis] })
    await user.click(await screen.findByRole('button', { name: 'Borrar' }))
    await user.click(screen.getByRole('button', { name: 'Sí, borrar' }))
    expect(await screen.findByText('Se borró la salida.')).toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(salidas).toHaveLength(0)
  })

  it('entrega un territorio personal tocándolo en el mapa y después lo marca devuelto', async () => {
    const user = userEvent.setup()
    const { rpc } = abrir('/salidas', { cuentas: [encargado], sesionDe: encargado.email })
    await user.click(await screen.findByRole('tab', { name: 'Personales' }))
    await user.click(screen.getByRole('button', { name: 'Tocar el 2' }))
    await user.type(screen.getByLabelText('A nombre de'), ' Marta Ruiz ')
    await user.click(screen.getByRole('button', { name: 'Entregar' }))
    expect(rpc).toHaveBeenCalledWith('entregar_territorio_personal', { p_numero: 2, p_nombre: 'Marta Ruiz', p_fecha: hoy })
    expect(await screen.findByText('Se entregó el territorio 2 a Marta Ruiz.')).toBeInTheDocument()
    expect(screen.getByText('Marta Ruiz').closest('li')).toHaveTextContent('Territorio 2, Marta Ruiz')
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-personales', '2')

    await user.click(screen.getByRole('button', { name: 'Marcar devuelto el 2' }))
    await user.click(screen.getByRole('button', { name: 'Sí, lo devolvió hoy' }))
    expect(await screen.findByText('El territorio 2 quedó devuelto.')).toBeInTheDocument()
    expect(screen.getByText('No hay territorios entregados en forma personal.')).toBeInTheDocument()
  })

  it('el conductor no entra a armar salidas', async () => {
    abrir('/salidas', { cuentas: [conductor], sesionDe: conductor.email })
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Mapa de territorios' })).toBeInTheDocument())
  })
})

describe('Mis salidas (conductor)', () => {
  it('muestra solo las salidas del conductor, con lugar, grupos y territorios', async () => {
    const { rpc } = abrir('/mis-salidas', { cuentas: [conductor], sesionDe: conductor.email, salidas: [salidaDeLuis, salidaDeJuan] })
    const tarjeta = await screen.findByRole('article')
    expect(tarjeta).toHaveTextContent('17:00')
    expect(tarjeta).toHaveTextContent('Salón')
    expect(tarjeta).toHaveTextContent('con el grupo 1')
    expect(tarjeta).toHaveTextContent('Territorios1')
    expect(rpc).toHaveBeenCalledWith('salidas_lista', expect.objectContaining({ p_solo_mias: true }))
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-elegidos', '1')
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-lugar', '7')
  })

  it('cierra una salida que ya pasó y saca el territorio que no se hizo', async () => {
    const user = userEvent.setup()
    const ayer = { ...salidaDeJuan, fecha: hoyLocal(new Date(Date.now() - 86_400_000)), territorios: [{ id: 10, numero: 1 }, { id: 20, numero: 2 }] }
    const { rpc } = abrir('/mis-salidas', { cuentas: [conductor], sesionDe: conductor.email, salidas: [ayer] })
    expect(await screen.findByRole('heading', { name: 'Falta cerrar' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar salida' }))
    await user.click(screen.getByRole('button', { name: 'Territorio 2' }))
    await user.click(screen.getByRole('button', { name: 'Guardar y cerrar' }))
    expect(rpc).toHaveBeenCalledWith('cerrar_salida', { p_id: 2, p_no_trabajados: [20] })
    await vi.waitFor(() => expect(screen.queryByRole('heading', { name: 'Falta cerrar' })).not.toBeInTheDocument())
  })

  it('sin salidas lo dice', async () => {
    abrir('/mis-salidas', { cuentas: [conductor], sesionDe: conductor.email, salidas: [salidaDeLuis] })
    expect(await screen.findByText('No tenés salidas asignadas por ahora.')).toBeInTheDocument()
  })

  it('sin internet muestra las últimas que se cargaron', async () => {
    const primera = abrir('/mis-salidas', { cuentas: [conductor], sesionDe: conductor.email, salidas: [salidaDeJuan] })
    await screen.findByRole('article')
    primera.unmount()

    abrir('/mis-salidas', { cuentas: [conductor], sesionDe: conductor.email, sinInternet: true })
    expect(await screen.findByText('Sin conexión: estás viendo lo último que se cargó.')).toBeInTheDocument()
    expect(screen.getByRole('article')).toHaveTextContent('17:00')
  })
})
