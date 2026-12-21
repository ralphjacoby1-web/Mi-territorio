import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import { hoyLocal, type Lugar, type Salida } from '../salidas/salidas'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

// Leaflet necesita un navegador de verdad: el mapa se reemplaza por lo que recibe.
vi.mock('../salidas/MapaSalida', () => ({
  MapaSalida: ({
    marcandoPunto,
    onMarcarPunto,
    lugarElegido,
    yo,
  }: {
    marcandoPunto?: boolean
    onMarcarPunto?: (lat: number, lng: number) => void
    lugarElegido?: number | null
    yo?: { lat: number; lng: number } | null
  }) => (
    <div data-testid="mapa-salida" data-lugar={lugarElegido ?? ''} data-yo={yo ? `${yo.lat},${yo.lng}` : ''}>
      {marcandoPunto && (
        <button type="button" onClick={() => onMarcarPunto?.(-37.12, -56.87)}>
          Tocar el mapa
        </button>
      )}
    </div>
  ),
}))

const lugares: Lugar[] = [
  { id: 7, nombre: 'Salón', direccion: 'Av. Bunge 100', lat: -37.1, lng: -56.86 },
  { id: 8, nombre: 'Plaza', direccion: null, lat: -37.11, lng: -56.85 },
]
const salida: Salida = {
  id: 2,
  fecha: hoyLocal(new Date(Date.now() + 5 * 86_400_000)),
  hora: '17:00:00',
  conductor_id: 'u-juan',
  conductor: 'Juan Pérez',
  lugar: lugares[0],
  grupos: [],
  territorios: [{ id: 10, numero: 1 }],
}

function abrir(ruta: string, opciones: Parameters<typeof supabaseFalso>[0]) {
  const falso = supabaseFalso({ lugares, ...opciones })
  const resultado = render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={[ruta]}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return { ...falso, ...resultado }
}
const comoJuan = { cuentas: [conductor], sesionDe: conductor.email }

/** Un GPS de mentira: guarda a quién avisarle para mover el celular desde la prueba. */
function gpsFalso(permiso: PermissionState = 'prompt') {
  const gps = {
    mover: (_lat: number, _lng: number) => {},
    fallar: (_codigo: number) => {},
    watchPosition: vi.fn((bien: PositionCallback, mal: PositionErrorCallback) => {
      gps.mover = (latitude, longitude) => act(() => bien({ coords: { latitude, longitude, accuracy: 10 } } as GeolocationPosition))
      gps.fallar = (code) => act(() => mal({ code, PERMISSION_DENIED: 1 } as GeolocationPositionError))
      return 33
    }),
    clearWatch: vi.fn(),
  }
  vi.stubGlobal('navigator', Object.create(navigator, {
    geolocation: { value: gps },
    permissions: { value: { query: async () => ({ state: permiso }) } },
  }))
  return gps
}
afterEach(() => vi.unstubAllGlobals())

describe('Cómo llegar', () => {
  it('abre Google Maps con el lugar de encuentro como destino', async () => {
    abrir('/mis-salidas', { ...comoJuan, salidas: [salida] })
    const enlace = await screen.findByRole('link', { name: 'Cómo llegar' })
    const url = new URL(enlace.getAttribute('href')!)
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/dir/')
    expect(Object.fromEntries(url.searchParams)).toEqual({ api: '1', destination: '-37.1,-56.86' })
  })

  it('no aparece si la salida no tiene lugar', async () => {
    abrir('/mis-salidas', { ...comoJuan, salidas: [{ ...salida, lugar: null }] })
    await screen.findByRole('article')
    expect(screen.queryByRole('link', { name: 'Cómo llegar' })).not.toBeInTheDocument()
  })
})

describe('Ubicación en vivo', () => {
  it('pide la ubicación al tocar el botón, sigue al conductor y deja de seguirlo al salir', async () => {
    const user = userEvent.setup()
    const gps = gpsFalso()
    const { unmount } = abrir('/mis-salidas', { ...comoJuan, salidas: [salida] })
    const boton = await screen.findByRole('button', { name: 'Ver dónde estoy' })
    expect(gps.watchPosition).not.toHaveBeenCalled()
    await user.click(boton)
    expect(screen.getByText('Buscando tu ubicación…')).toBeInTheDocument()

    gps.mover(-37.109, -56.86)
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-yo', '-37.109,-56.86')
    expect(screen.getByText(/Estás a 1 km de Salón/)).toBeInTheDocument()
    gps.mover(-37.102, -56.86)
    expect(screen.getByTestId('mapa-salida')).toHaveAttribute('data-yo', '-37.102,-56.86')
    expect(screen.getByText(/Estás a 220 m de Salón/)).toBeInTheDocument()

    unmount()
    expect(gps.clearWatch).toHaveBeenCalledWith(33)
  })

  it('si el permiso ya estaba dado arranca sola', async () => {
    const gps = gpsFalso('granted')
    const { unmount } = abrir('/mis-salidas', { ...comoJuan, salidas: [salida] })
    await screen.findByRole('button', { name: 'Centrar en mí' })
    expect(gps.watchPosition).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('sin permiso lo explica y deja probar de nuevo', async () => {
    const user = userEvent.setup()
    const gps = gpsFalso()
    abrir('/mis-salidas', { ...comoJuan, salidas: [salida] })
    await user.click(await screen.findByRole('button', { name: 'Ver dónde estoy' }))
    gps.fallar(1)
    expect(screen.getByRole('alert')).toHaveTextContent('no tiene permiso para ver tu ubicación')
    expect(screen.getByRole('button', { name: 'Ver dónde estoy' })).toBeInTheDocument()
  })
})

describe('Cambiar el lugar de encuentro', () => {
  it('elige otro lugar de la lista', async () => {
    const user = userEvent.setup()
    const { salidas } = abrir('/mis-salidas', { ...comoJuan, salidas: [salida] })
    await user.click(await screen.findByRole('button', { name: 'Cambiar el lugar' }))
    const form = await screen.findByRole('form', { name: 'Cambiar el lugar de encuentro' })
    expect(within(form).getByRole('button', { name: 'Guardar el cambio' })).toBeDisabled()
    await user.selectOptions(within(form).getByLabelText('Lugar de encuentro'), '8')
    await user.click(within(form).getByRole('button', { name: 'Guardar el cambio' }))
    expect(await screen.findByText(/se juntan en Plaza/)).toBeInTheDocument()
    expect(screen.getByRole('article')).toHaveTextContent('Plaza')
    expect(salidas[0].lugar?.id).toBe(8)
  })

  it('marca un lugar nuevo en el mapa', async () => {
    const user = userEvent.setup()
    const { rpc, salidas } = abrir('/mis-salidas', { ...comoJuan, salidas: [salida] })
    await user.click(await screen.findByRole('button', { name: 'Cambiar el lugar' }))
    await user.click(await screen.findByRole('button', { name: 'Tocar el mapa' }))
    await user.click(screen.getByRole('button', { name: 'Guardar el cambio' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escribí un nombre')
    await user.type(screen.getByLabelText('Nombre del lugar nuevo'), 'Kiosco')
    await user.click(screen.getByRole('button', { name: 'Guardar el cambio' }))
    expect(await screen.findByText(/se juntan en Kiosco/)).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledWith('guardar_lugar_encuentro', expect.objectContaining({ p_nombre: 'Kiosco', p_lat: -37.12, p_lng: -56.87 }))
    expect(salidas[0].lugar?.nombre).toBe('Kiosco')
  })

  it('si la salida pasó a otro conductor lo dice, y al reintentar no repite el lugar nuevo', async () => {
    const user = userEvent.setup()
    const { salidas, lugares: guardados } = abrir('/mis-salidas', { ...comoJuan, salidas: [salida] })
    await user.click(await screen.findByRole('button', { name: 'Cambiar el lugar' }))
    await user.click(await screen.findByRole('button', { name: 'Tocar el mapa' }))
    await user.type(screen.getByLabelText('Nombre del lugar nuevo'), 'Kiosco')
    salidas[0] = { ...salidas[0], conductor_id: 'u-luis' }
    await user.click(screen.getByRole('button', { name: 'Guardar el cambio' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ya no está a tu cargo')
    await user.click(screen.getByRole('button', { name: 'Guardar el cambio' }))
    expect(guardados.filter((l) => l.nombre === 'Kiosco')).toHaveLength(1)
  })

  it('no se ofrece en una salida por teléfono', async () => {
    abrir('/mis-salidas', { ...comoJuan, salidas: [{ ...salida, lugar: null, por_telefono: true }] })
    await screen.findByRole('article')
    expect(screen.queryByRole('button', { name: 'Cambiar el lugar' })).not.toBeInTheDocument()
  })

  it.each(['/', '/salidas'])('el encargado ve el aviso en %s y lo saca con "Enterado"', async (ruta) => {
    const user = userEvent.setup()
    const { avisos } = abrir(ruta, { cuentas: [encargado], sesionDe: encargado.email, avisos: [{ id: 1, mensaje: 'Juan Pérez cambió el lugar.' }] })
    const zona = await screen.findByRole('region', { name: 'Cambios de lugar de encuentro' })
    expect(zona).toHaveTextContent('Juan Pérez cambió el lugar.')
    await user.click(within(zona).getByRole('button', { name: 'Enterado' }))
    expect(screen.queryByRole('region', { name: 'Cambios de lugar de encuentro' })).not.toBeInTheDocument()
    expect(avisos).toHaveLength(0)
  })
})
