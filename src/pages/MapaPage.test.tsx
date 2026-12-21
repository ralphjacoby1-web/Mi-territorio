import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

// Leaflet necesita un navegador de verdad; acá alcanza con ver qué le llega al mapa.
// Leaflet necesita un navegador de verdad; acá alcanza con ver qué le llega al mapa
// y simular los toques del usuario.
vi.mock('../mapa/MapaTerritorios', async () => {
  const { useImperativeHandle } = await import('react')
  return {
    MapaTerritorios: ({
      territorios,
      enfocado,
      onElegir,
      edicion,
      onCambio,
      control,
    }: {
      territorios: { numero: number }[]
      enfocado: number | null
      onElegir: (n: number) => void
      edicion?: { tipo: string }
      onCambio?: () => void
      control?: React.Ref<unknown>
    }) => {
      useImperativeHandle(control, () => ({ limite: () => editado, deshacerCambios: () => {} }))
      return (
        <div>
          <div data-testid="mapa" data-enfocado={enfocado ?? ''} data-edicion={edicion?.tipo ?? 'nada'}>
            {territorios.map((t) => t.numero).join(',')}
          </div>
          {territorios.map((t) => (
            <button key={t.numero} type="button" onClick={() => onElegir(t.numero)}>
              Tocar el {t.numero}
            </button>
          ))}
          <button type="button" onClick={() => onCambio?.()}>
            Mover un vértice
          </button>
        </div>
      )
    },
  }
})
const editado = { type: 'Polygon', coordinates: [[[-56.8, -37.1], [-56.79, -37.1], [-56.79, -37.11], [-56.8, -37.1]]] }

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

  it('el conductor no ve el modo edición', async () => {
    abrir({ cuentas: [conductor], sesionDe: conductor.email, territorios })
    await screen.findByText('2 territorios')
    expect(screen.queryByRole('button', { name: 'Editar mapa' })).not.toBeInTheDocument()
  })

  it('el encargado corrige un territorio y lo guarda', async () => {
    const { rpc } = abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    expect(screen.getByText('Tocá el territorio que querés corregir, o buscalo por número.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tocar el 2' }))
    expect(screen.getByRole('dialog', { name: 'Editando el 2' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Borrar lados' }))
    expect(screen.getByRole('button', { name: 'Borrar lados' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Mover un vértice' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(rpc).toHaveBeenCalledWith('guardar_limite_territorio', { p_numero: 2, p_limite: editado })
    expect(await screen.findByText('Se guardó el territorio 2.')).toBeInTheDocument()
    expect(screen.getByTestId('mapa')).toHaveAttribute('data-edicion', 'elegir')

    await user.click(screen.getByRole('button', { name: 'Achicar el panel' }))
    expect(screen.queryByPlaceholderText('Número nuevo')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Agrandar el panel' }))
    expect(screen.getByPlaceholderText('Número nuevo')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Terminar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar mapa' })).toBeInTheDocument()
  })

  it('el encargado dibuja un territorio nuevo', async () => {
    const { rpc } = abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    await user.type(screen.getByPlaceholderText('Número nuevo'), '2')
    await user.click(screen.getByRole('button', { name: 'Dibujar territorio' }))
    expect(screen.getByText('El territorio 2 ya está en el mapa. Tocalo para corregirlo.')).toBeInTheDocument()

    await user.clear(screen.getByPlaceholderText('Número nuevo'))
    await user.type(screen.getByPlaceholderText('Número nuevo'), '3')
    await user.click(screen.getByRole('button', { name: 'Dibujar territorio' }))
    expect(screen.getByRole('dialog', { name: 'Dibujando el 3' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mover un vértice' }))
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(rpc).toHaveBeenCalledWith('guardar_limite_territorio', { p_numero: 3, p_limite: editado })
    expect(await screen.findByText('3 territorios')).toBeInTheDocument()
  })

  it('el encargado quita un territorio del mapa después de confirmar', async () => {
    const { rpc } = abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    await user.click(screen.getByRole('button', { name: 'Tocar el 1' }))
    await user.click(screen.getByRole('button', { name: 'Quitar del mapa' }))
    expect(rpc).not.toHaveBeenCalledWith('quitar_limite_territorio', expect.anything())
    await user.click(screen.getByRole('button', { name: 'Sí, quitarlo' }))
    expect(rpc).toHaveBeenCalledWith('quitar_limite_territorio', { p_numero: 1 })
    expect(await screen.findByText('1 territorio')).toBeInTheDocument()
  })

  it('el encargado exporta una copia de todos los territorios', async () => {
    const crear = vi.fn((_b: Blob) => 'blob:copia')
    Object.assign(URL, { createObjectURL: crear, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    await user.click(screen.getByRole('button', { name: 'Exportar territorios' }))

    expect(click).toHaveBeenCalled()
    const copia = JSON.parse(await crear.mock.calls[0][0].text())
    expect(copia.type).toBe('FeatureCollection')
    expect(copia.features.map((f: { properties: { numero: number } }) => f.properties.numero)).toEqual([1, 2])
    expect(copia.features[0].geometry).toEqual(territorios[0].limite)
    expect(screen.getByText(/Se descargó territorios-congregacion-centro-.*\.geojson con 2 territorios/)).toBeInTheDocument()
    click.mockRestore()
  })

  it('el encargado vuelve a cargar una copia después de confirmar', async () => {
    const { rpc } = abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    const copia = {
      type: 'FeatureCollection',
      features: territorios.map((t) => ({ type: 'Feature', properties: { numero: t.numero }, geometry: t.limite })),
    }
    await user.upload(screen.getByLabelText('Cargar copia'), new File([JSON.stringify(copia)], 'copia.geojson'))
    expect(await screen.findByText(/La copia trae 2 territorios/)).toBeInTheDocument()
    expect(rpc).not.toHaveBeenCalledWith('restaurar_territorios', expect.anything())
    await user.click(screen.getByRole('button', { name: 'Sí, cargar la copia' }))
    expect(rpc).toHaveBeenCalledWith('restaurar_territorios', { p_copia: copia })
    expect(await screen.findByText('Se cargó la copia: 2 territorios.')).toBeInTheDocument()
  })

  it('avisa si el archivo no es una copia', async () => {
    abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    await user.upload(screen.getByLabelText('Cargar copia'), new File(['hola'], 'otra-cosa.json'))
    expect(await screen.findByText('El archivo no es una copia de territorios (no se puede leer).')).toBeInTheDocument()
  })

  it('sin territorios cargados lo dice', async () => {
    abrir({ cuentas: [encargado], sesionDe: encargado.email })
    expect(await screen.findByText('Tu congregación todavía no tiene territorios cargados.')).toBeInTheDocument()
  })
})
