import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import type { Manzana } from '../calles/manzanas'
import type { TerritorioEnSalida } from '../avance/useAvance'
import { hoyLocal, type Salida } from '../salidas/salidas'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

// Leaflet necesita un navegador de verdad: el mapa se reemplaza por botones que simulan los toques.
vi.mock('../avance/MapaAvance', () => ({
  MapaAvance: ({
    territorios,
    onTocarManzana,
    marcandoPunto,
    onMarcarPunto,
  }: {
    territorios: TerritorioEnSalida[]
    onTocarManzana?: (t: number, m: Manzana) => void
    marcandoPunto?: boolean
    onMarcarPunto?: (lat: number, lng: number) => void
  }) => (
    <div>
      {territorios.flatMap((t) =>
        t.manzanas.map((m, i) => (
          <button key={m.clave} type="button" onClick={() => onTocarManzana?.(t.territorio.id, m)}>
            Tocar manzana {i + 1}
          </button>
        )),
      )}
      {marcandoPunto && (
        <>
          <button type="button" onClick={() => onMarcarPunto?.(-37.0999, -56.8595)}>
            Tocar una casa
          </button>
          <button type="button" onClick={() => onMarcarPunto?.(-37.2, -56.8)}>
            Tocar lejos
          </button>
        </>
      )}
    </div>
  ),
}))

vi.mock('../salidas/MapaSalida', () => ({ MapaSalida: () => null }))

// Dos manzanas de unos 90 m, una al lado de la otra: Norte arriba, Sur abajo.
vi.mock('../calles/manzanas', async (original) => {
  const real = await original<typeof import('../calles/manzanas')>()
  const red = real.leerRed({
    nombres: ['Norte', 'Sur', 'Oeste', 'Medio', 'Este'],
    tramos: [
      [0, [-5686000, -3710000, -5685900, -3710000]],
      [3, [-5685900, -3710000, -5685900, -3710100]],
      [1, [-5685900, -3710100, -5686000, -3710100]],
      [2, [-5686000, -3710100, -5686000, -3710000]],
      [0, [-5685900, -3710000, -5685800, -3710000]],
      [4, [-5685800, -3710000, -5685800, -3710100]],
      [1, [-5685800, -3710100, -5685900, -3710100]],
    ],
    manzanas: [
      [-5685950, -3710050, [[0], [1], [2], [3]]],
      [-5685850, -3710050, [[4], [5], [6], [1]]],
    ],
  })
  return { ...real, cargarRed: async () => red }
})

const limite = {
  type: 'Polygon',
  coordinates: [[[-56.86, -37.1], [-56.858, -37.1], [-56.858, -37.101], [-56.86, -37.101], [-56.86, -37.1]]],
}
const territorios = [{ id: 10, numero: 1, nombre: null, tipo: null, limite }]
const hoy = hoyLocal()
const salida: Salida = {
  id: 5,
  fecha: hoy,
  hora: '00:00:00',
  conductor_id: 'u-juan',
  conductor: 'Juan Pérez',
  lugar: null,
  grupos: [],
  territorios: [{ id: 10, numero: 1 }],
}
const sinHacer = { territorio_id: 10, hechas: [], anteriores: [] }

function abrir(opciones: Parameters<typeof supabaseFalso>[0], ruta = `/salida/${hoy}/5`) {
  const falso = supabaseFalso({ cuentas: [conductor, encargado], sesionDe: conductor.email, salidas: [salida], territorios, avance: [sinHacer], ...opciones })
  const vista = render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={[ruta]}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return { ...falso, ...vista }
}

const resumen = () => screen.findByRole('list', { name: 'Resumen de cuadras' })

describe('marcar cuadras', () => {
  it('el conductor llega desde Mis salidas, marca una manzana y lo puede deshacer', async () => {
    const falso = abrir({}, '/mis-salidas')
    await userEvent.click(await screen.findByRole('link', { name: 'Marcar cuadras' }))
    expect(await resumen()).toHaveTextContent('0 de 8 cuadras hechas, faltan 8')
    await userEvent.click(screen.getByRole('button', { name: 'Tocar manzana 1' }))
    expect(await resumen()).toHaveTextContent('4 de 8 cuadras hechas, faltan 4 (1 de 2 manzanas completas)')
    await waitFor(() => expect(falso.avance[0].hechas).toHaveLength(4))
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(await resumen()).toHaveTextContent('0 de 8')
    await waitFor(() => expect(falso.avance[0].hechas).toHaveLength(0))
  })

  it('se marca una sola cuadra desde la lista, y tocar la manzana completa el resto', async () => {
    abrir({})
    const cuadra = (await screen.findAllByRole('checkbox', { name: 'Norte', hidden: true }))[0]
    await userEvent.click(cuadra)
    expect(await resumen()).toHaveTextContent('1 de 8')
    await userEvent.click(screen.getByRole('button', { name: 'Tocar manzana 1' }))
    expect(await resumen()).toHaveTextContent('4 de 8')
    await userEvent.click(screen.getByRole('button', { name: 'Tocar manzana 2' }))
    expect(await resumen()).toHaveTextContent('Territorio 1: completo ✓')
    await userEvent.click(screen.getByRole('button', { name: 'Tocar manzana 1' }))
    expect(await resumen()).toHaveTextContent('4 de 8')
  })

  it('avisa qué faltó la vez anterior', async () => {
    const m = '-5685950,-3710050'
    const lados = ['-5685950,-3710000', '-5685900,-3710050', '-5685950,-3710100', '-5686000,-3710050']
    abrir({ avance: [{ ...sinHacer, anteriores: [{ fecha: '2026-12-01', hechas: lados.map((l) => `${m}/${l}`) }] }] })
    expect(await screen.findByText(/El 1 quedó a medias el 01\/12\. Conviene empezar por las 4 cuadras que faltaron/)).toBeInTheDocument()
  })

  it('sin internet guarda las marcas en el celular y las manda después', async () => {
    const primero = abrir({})
    await resumen()
    primero.rpc.mockImplementation(async () => ({ data: null, error: new Error('Failed to fetch') }) as never)
    await userEvent.click(screen.getByRole('button', { name: 'Tocar manzana 1' }))
    expect(await screen.findByText(/lo que marcás queda guardado en este celular/)).toBeInTheDocument()
    expect(await resumen()).toHaveTextContent('4 de 8')
    primero.unmount()

    // Vuelve a abrir la app con internet, en otra pantalla.
    const despues = abrir({}, '/')
    await waitFor(() => expect(despues.avance[0].hechas).toHaveLength(4))
    expect(Object.keys(localStorage).some((k) => k.startsWith('mi-territorio:marcas:'))).toBe(false)
  })

  it('si la base rechaza la marca, lo dice y la saca', async () => {
    const falso = abrir({})
    await resumen()
    falso.avance.length = 0
    await userEvent.click(screen.getByRole('button', { name: 'Tocar manzana 1' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ese territorio ya no es de esta salida.')
    expect(await resumen()).toHaveTextContent('0 de 8')
  })

  it('en una salida de otro, cerrada o futura no se marca', async () => {
    const { unmount } = abrir({ salidas: [{ ...salida, conductor_id: 'u-luis', conductor: 'Luis Díaz' }] })
    await userEvent.click(await screen.findByRole('button', { name: 'Tocar manzana 1' }))
    expect(await resumen()).toHaveTextContent('0 de 8')
    expect(screen.queryByRole('button', { name: 'Agregar una dirección' })).not.toBeInTheDocument()
    unmount()
    abrir({ salidas: [{ ...salida, cerrada: true }] })
    expect(await screen.findByText(/La salida está cerrada/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument()
  })

  it('el encargado ve lo que marcó el conductor, y al cerrar aparece el resumen', async () => {
    const hechas = ['-5685950,-3710050/-5685950,-3710000']
    abrir({ sesionDe: encargado.email, avance: [{ ...sinHacer, hechas }] }, '/salidas')
    expect(await screen.findByRole('link', { name: 'Ver las cuadras' })).toHaveAttribute('href', `/salida/${hoy}/5`)
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar salida' }))
    expect(await resumen()).toHaveTextContent('1 de 8 cuadras hechas, faltan 7')
  })
})

describe('recorrido a pie', () => {
  it('muestra distancia, tiempo y los pasos de lo que falta', async () => {
    abrir({})
    await userEvent.click(await screen.findByRole('button', { name: 'Ver recorrido' }))
    // Las dos manzanas miden unos 90 x 111 m: el contorno y la calle del medio.
    expect(screen.getByText(/minutos caminando/)).toHaveTextContent(/^\d{3} m, unos \d+ minutos caminando$/)
    const pasos = within(screen.getByRole('list', { name: 'Paso a paso', hidden: true })).getAllByRole('listitem', { hidden: true })
    expect(pasos.some((p) => p.textContent?.startsWith('Medio'))).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Sacar del mapa' }))
    expect(screen.queryByText(/minutos caminando/)).not.toBeInTheDocument()
  })

  it('con todo hecho no hay recorrido', async () => {
    abrir({})
    await userEvent.click(await screen.findByRole('button', { name: 'Tocar manzana 1' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tocar manzana 2' }))
    await userEvent.click(screen.getByRole('button', { name: 'Ver recorrido' }))
    expect(screen.getByText('No queda nada para recorrer en el 1.')).toBeInTheDocument()
  })
})

describe('No visitar', () => {
  it('el conductor marca la casa en el mapa y la calle queda escrita', async () => {
    const falso = abrir({})
    await userEvent.click(await screen.findByRole('button', { name: 'Agregar una dirección' }))
    const form = within(screen.getByRole('form', { name: 'Dirección a no visitar' }))
    await userEvent.click(form.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Tocá en el mapa')
    await userEvent.click(screen.getByRole('button', { name: 'Tocar lejos' }))
    expect(form.getByText(/queda fuera/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tocar una casa' }))
    expect(form.getByLabelText('Dirección')).toHaveValue('Norte ')
    await userEvent.type(form.getByLabelText('Dirección'), '123')
    await userEvent.type(form.getByLabelText('Nota (opcional)'), 'Pidió no volver')
    await userEvent.click(form.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Norte 123')).toBeInTheDocument()
    expect(screen.getByText('Pidió no volver')).toBeInTheDocument()
    expect(falso.noVisitar[0]).toMatchObject({ territorio_id: 10, cargado_por: 'u-juan', lat: -37.0999 })
    // El conductor corrige la suya pero no la borra.
    expect(screen.getByRole('button', { name: 'Cambiar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Borrar' })).not.toBeInTheDocument()
  })

  it('el encargado la puede borrar', async () => {
    const n = { id: 1, territorio_id: 10, direccion: 'Sur 50', nota: null, fecha: hoy, cargado_por: 'u-juan', autor: 'Juan Pérez', lat: -37.1, lng: -56.859 }
    const falso = abrir({ sesionDe: encargado.email, noVisitar: [n] })
    await userEvent.click(await screen.findByRole('button', { name: 'Borrar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, borrar' }))
    expect(await screen.findByText('No hay ninguna en los territorios de esta salida.')).toBeInTheDocument()
    expect(falso.noVisitar).toHaveLength(0)
  })
})
