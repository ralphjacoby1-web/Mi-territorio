import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { Rutas } from '../App'
import { AuthProvider } from '../auth/AuthProvider'
import type { Territorio } from '../mapa/territorios'
import type { Pintura } from '../mapa/vistas'
import { sumarDias } from '../planilla/planilla'
import { hoyLocal, type Salida } from '../salidas/salidas'
import { conductor, encargado, supabaseFalso } from '../test/supabase-falso'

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
      pintar,
      personales,
    }: {
      territorios: Territorio[]
      enfocado: number | null
      onElegir: (n: number) => void
      edicion?: { tipo: string }
      onCambio?: () => void
      control?: React.Ref<unknown>
      pintar: (t: Territorio) => Pintura
      personales?: ReadonlyMap<number, string>
    }) => {
      useImperativeHandle(control, () => ({ limite: () => editado, deshacerCambios: () => {} }))
      return (
        <div>
          <div data-testid="mapa" data-enfocado={enfocado ?? ''} data-edicion={edicion?.tipo ?? 'nada'} data-colores={territorios.map((t) => pintar(t).relleno).join(' ')} data-personales={[...(personales ?? [])].join(' ')}>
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

const salidaCon = (id: number, fecha: string, numeros: number[]): Salida => ({
  id,
  fecha,
  hora: '09:30:00',
  conductor_id: 'c',
  conductor: 'Luis Díaz',
  lugar: null,
  grupos: [],
  toda_congregacion: true,
  territorios: numeros.map((n) => ({ id: n, numero: n })),
})

function abrir(opciones: Parameters<typeof supabaseFalso>[0]) {
  const falso = supabaseFalso(opciones)
  render(
    <AuthProvider client={falso.client}>
      <MemoryRouter initialEntries={['/']}>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
  return falso
}

/** Las vistas se abren con un botón, y quedan abiertas hasta que se cierran. */
async function verVista(user: ReturnType<typeof userEvent.setup>, nombre: string) {
  if (!screen.queryByRole('region', { name: 'Vista del mapa' })) await user.click(screen.getByRole('button', { name: 'Cambiar la vista del mapa' }))
  await user.click(screen.getByRole('button', { name: nombre }))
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
    expect(screen.getByRole('region', { name: 'Ficha del territorio 2' })).toBeInTheDocument()
  })

  it('los personales van en rojo con el nombre, y la ficha dice de quién son y desde cuándo', async () => {
    const base = { territorio_id: 2, numero: 2 }
    abrir({
      cuentas: [encargado],
      sesionDe: encargado.email,
      territorios,
      personales: [
        { ...base, publicador: 'Marta Ruiz', fecha_entrega: '2026-12-01', fecha_devolucion: null },
        { ...base, publicador: 'Luis Díaz', fecha_entrega: '2026-06-01', fecha_devolucion: '2026-08-01' },
      ],
    })
    const user = userEvent.setup()
    await waitFor(() => expect(screen.getByTestId('mapa')).toHaveAttribute('data-personales', '2,Marta Ruiz'))
    expect(screen.getByTestId('mapa')).toHaveAttribute('data-colores', 'var(--territorio) var(--personal)')
    await user.click(screen.getByRole('button', { name: 'Tocar el 2' }))
    expect(screen.getByText('Lo tiene Marta Ruiz')).toBeInTheDocument()
    const historial = await screen.findByRole('region', { name: 'Historial' })
    expect(await within(historial).findByText(/lo tiene ahora/)).toBeInTheDocument()
    expect(within(historial).getByText(/Luis Díaz/).closest('li')).toHaveTextContent('lo devolvió el')
    await user.click(screen.getByRole('button', { name: 'Editar mapa' }))
    expect(screen.getByTestId('mapa')).toHaveAttribute('data-personales', '')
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

    // La ficha del recién dibujado pide su historial con el id que le dio la base.
    await user.click(screen.getByRole('button', { name: 'Terminar' }))
    await user.click(screen.getByRole('button', { name: 'Tocar el 3' }))
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('historial_territorio', { p_territorio: 500 }))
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

  it('al tocar un territorio se abre su ficha con el tipo y la última vez que se trabajó', async () => {
    const hace = (dias: number) => {
      const d = new Date()
      d.setDate(d.getDate() - dias)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    abrir({
      cuentas: [conductor],
      sesionDe: conductor.email,
      historial: {
        [(territorios[0] as { id: number }).id]: [
          { salida_id: 1, fecha: hace(10), hora: '09:30:00', conductor: 'Luis Díaz', lugar: 'Salón', grupos: ['Grupo 1'], toda_congregacion: false, cerrada: false },
        ],
      },
      territorios: [
        { ...territorios[0], tipo: 'Casas', tipo_id: 1, tipo_color: '#16a34a', ultima_vez: hace(10), plazo_aviso_dias: 120 },
        { ...territorios[1], ultima_vez: hace(150), plazo_aviso_dias: 120 },
      ],
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Tocar el 1' }))
    const ficha = screen.getByRole('region', { name: 'Ficha del territorio 1' })
    expect(ficha).toHaveTextContent('Casas')
    expect(ficha).toHaveTextContent('Última vezHace 10 días')
    expect(ficha).not.toHaveTextContent('Pasó el plazo')
    expect((await within(ficha).findByText(/Luis Díaz/)).closest('li')).toHaveTextContent('Salón, Grupo 1, sin cerrar')

    await user.click(screen.getByRole('button', { name: 'Tocar el 2' }))
    const otra = screen.getByRole('region', { name: 'Ficha del territorio 2' })
    expect(otra).toHaveTextContent('Sin tipo')
    expect(otra).toHaveTextContent('Última vezHace 5 meses')
    expect(otra).toHaveTextContent('Pasó el plazo de 4 meses.')
    await user.click(screen.getByRole('button', { name: 'Cerrar la ficha' }))
    expect(screen.queryByRole('region', { name: /Ficha/ })).not.toBeInTheDocument()
  })

  it('a quien sale hoy lo espera su salida, y al cerrarla queda el mapa', async () => {
    const hoy = { ...salidaCon(5, hoyLocal(), [1, 2]), conductor_id: 'u-juan', lugar: { id: 1, nombre: 'Plaza', direccion: null, lat: -37.1, lng: -56.87 } }
    const ajena = salidaCon(6, hoyLocal(), [1])
    abrir({ cuentas: [conductor], sesionDe: conductor.email, territorios, salidas: [ajena, hoy] })
    const user = userEvent.setup()
    const hoja = await screen.findByRole('region', { name: 'Tu salida de hoy' })
    expect(within(hoja).getByRole('heading', { level: 2 })).toHaveTextContent(/a las 9:30$/)
    expect(within(hoja).getByText('Plaza, con toda la congregación')).toBeInTheDocument()
    expect(within(hoja).getByRole('link', { name: 'Empezar a marcar manzanas' })).toHaveAttribute('href', `/salida/${hoyLocal()}/5`)
    // El 2 está más cerca de la plaza.
    expect(within(hoja).getAllByRole('listitem').map((l) => l.textContent)).toEqual([expect.stringMatching(/^2Territorio 2/), expect.stringMatching(/^1Territorio 1/)])

    // Tocar uno abre su ficha en lugar de la hoja; al cerrarla, vuelve.
    await user.click(within(hoja).getByRole('button', { name: /Territorio 2/ }))
    expect(await screen.findByRole('region', { name: 'Ficha del territorio 2' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Tu salida de hoy' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar la ficha' }))
    await user.click(within(await screen.findByRole('region', { name: 'Tu salida de hoy' })).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('region', { name: 'Tu salida de hoy' })).not.toBeInTheDocument()
  })

  it('sin una salida abierta para hoy no aparece ninguna hoja', async () => {
    const mia = { conductor_id: 'u-juan' }
    abrir({
      cuentas: [conductor],
      sesionDe: conductor.email,
      territorios,
      salidas: [{ ...salidaCon(5, hoyLocal(), [1]), ...mia, cerrada: true }, { ...salidaCon(6, sumarDias(hoyLocal(), 1), [2]), ...mia }],
    })
    await screen.findByTestId('mapa')
    await waitFor(() => expect(screen.getByTestId('mapa')).toHaveTextContent('1,2'))
    expect(screen.queryByRole('region', { name: 'Tu salida de hoy' })).not.toBeInTheDocument()
  })

  it('la vista de la semana pinta los territorios que salen, y la de calor cuánto espera cada uno', async () => {
    const hoy = hoyLocal()
    abrir({
      cuentas: [conductor],
      sesionDe: conductor.email,
      territorios: [
        { ...territorios[0], ultima_vez: sumarDias(hoy, -10) },
        { ...territorios[1], ultima_vez: sumarDias(hoy, -200) },
      ],
      salidas: [
        salidaCon(1, hoy, [2]),
        salidaCon(2, sumarDias(hoy, 7), [1]),
        { ...salidaCon(3, sumarDias(hoy, -10), [1]), cerrada: true },
        { ...salidaCon(4, sumarDias(hoy, -200), [2]), cerrada: true },
      ],
    })
    const user = userEvent.setup()
    const mapa = await screen.findByTestId('mapa')
    expect(mapa).toHaveAttribute('data-colores', 'var(--territorio) var(--territorio)')

    await verVista(user, 'Semana')
    expect(await screen.findByText(/Sale 1 territorio en la semana del/)).toBeInTheDocument()
    expect(mapa).toHaveAttribute('data-colores', 'var(--territorio) var(--elegido)')
    await user.click(screen.getByRole('button', { name: 'La que viene' }))
    expect(mapa).toHaveAttribute('data-colores', 'var(--elegido) var(--territorio)')

    await verVista(user, 'Calor')
    expect(await screen.findByText('1 territorio espera hace más de cuatro meses')).toBeInTheDocument()
    expect(mapa).toHaveAttribute('data-colores', 'var(--calor-0) var(--calor-4)')
    // Hace veinte semanas el 2 llevaba dos meses y el 1 todavía no tenía nada.
    const fecha = screen.getByRole('slider', { name: 'Fecha' })
    fireEvent.change(fecha, { target: { value: String(Number(fecha.getAttribute('max')) - 20) } })
    expect(screen.getByText('Ningún territorio espera hace más de cuatro meses')).toBeInTheDocument()
    expect(mapa).toHaveAttribute('data-colores', 'var(--territorio) var(--calor-1)')
  })

  it('desde la ficha el encargado empieza a editar ese territorio, y anota que devolvieron uno personal', async () => {
    const falso = abrir({
      cuentas: [encargado],
      sesionDe: encargado.email,
      territorios,
      personales: [{ territorio_id: 2, numero: 2, publicador: 'Marta Ruiz', fecha_entrega: '2026-03-01', fecha_devolucion: null }],
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Tocar el 2' }))
    await user.click(await screen.findByRole('button', { name: 'Marcar como devuelto' }))
    const pregunta = screen.getByRole('alertdialog', { name: '¿Marta Ruiz devolvió el 2?' })
    await user.click(within(pregunta).getByRole('button', { name: 'Sí, lo devolvió hoy' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(falso.rpc).toHaveBeenCalledWith('devolver_territorio_personal', { p_numero: 2, p_fecha: hoyLocal() })
    expect(screen.getByTestId('mapa')).toHaveAttribute('data-personales', '')
    expect(screen.queryByText('Lo tiene Marta Ruiz')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Editar el territorio 2' }))
    expect(screen.getByRole('dialog', { name: 'Editando el 2' })).toBeInTheDocument()
  })

  it('el encargado crea un tipo y se lo asigna a los territorios tocándolos', async () => {
    const { rpc, tipos } = abrir({ cuentas: [encargado], sesionDe: encargado.email, territorios })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    await user.click(screen.getByRole('tab', { name: 'Tipos' }))
    expect(screen.getByTestId('mapa')).toHaveAttribute('data-colores', '#9ca3af #9ca3af')
    expect(screen.getByText(/Todavía no hay tipos/)).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('Tipo nuevo'), 'Edificios')
    await user.click(screen.getByRole('button', { name: 'Crear tipo' }))
    expect(await screen.findByText('Se creó el tipo Edificios.')).toBeInTheDocument()
    expect(tipos.map((t) => t.nombre)).toEqual(['Edificios'])

    await user.type(screen.getByPlaceholderText('Tipo nuevo'), 'Edificios')
    await user.click(screen.getByRole('button', { name: 'Crear tipo' }))
    expect(await screen.findByText('Ya hay un tipo que se llama "Edificios".')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Asignar' }))
    expect(screen.getByText('Asignando: Edificios')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tocar el 2' }))
    expect(rpc).toHaveBeenCalledWith('asignar_tipo_territorio', { p_numero: 2, p_tipo_id: 100 })
    expect(await screen.findByText('Territorio 2: Edificios.')).toBeInTheDocument()
    expect(screen.getByTestId('mapa')).toHaveAttribute('data-edicion', 'elegir')

    await user.click(screen.getByRole('button', { name: 'Listo' }))
    expect(screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === 'Edificios (1)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Terminar' }))

    // Fuera del modo edición se puede filtrar por tipo.
    await verVista(user, 'Tipos')
    await user.click(screen.getByRole('button', { name: 'Edificios' }))
    expect(screen.getByTestId('mapa')).toHaveTextContent(/^2$/)
    await user.click(screen.getByRole('button', { name: 'Sin tipo' }))
    expect(screen.getByTestId('mapa')).toHaveTextContent(/^1$/)
    // El filtro es de esa vista: en las otras están todos.
    await verVista(user, 'Normal')
    expect(screen.getByTestId('mapa')).toHaveTextContent(/^1,2$/)
  })

  it('el encargado le cambia el nombre a un tipo y lo borra', async () => {
    const { tipos } = abrir({
      cuentas: [encargado],
      sesionDe: encargado.email,
      territorios: [{ ...territorios[0], tipo: 'Casas', tipo_id: 1, tipo_color: '#16a34a' }, territorios[1]],
      tipos: [{ id: 1, nombre: 'Casas', color: '#16a34a' }],
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    await user.click(screen.getByRole('tab', { name: 'Tipos' }))
    await user.click(screen.getByRole('button', { name: 'Cambiar el nombre de Casas' }))
    const campo = screen.getByLabelText('Nombre nuevo del tipo Casas')
    await user.clear(campo)
    await user.type(campo, 'Casas bajas')
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText(/Casas bajas/)).toBeInTheDocument()
    expect(tipos[0].nombre).toBe('Casas bajas')

    await user.click(screen.getByRole('button', { name: 'Cambiar el color de Casas bajas' }))
    await user.click(screen.getByRole('button', { name: 'Color #2563eb' }))
    expect(tipos[0].color).toBe('#2563eb')

    await user.click(screen.getByRole('button', { name: 'Borrar el tipo Casas bajas' }))
    expect(screen.getByText(/Los 1 territorios que lo tienen quedan sin tipo/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sí, borrarlo' }))
    expect(await screen.findByText(/Todavía no hay tipos/)).toBeInTheDocument()
    expect(tipos).toEqual([])
  })

  it('al editar un territorio se le puede elegir el tipo', async () => {
    const { rpc } = abrir({
      cuentas: [encargado],
      sesionDe: encargado.email,
      territorios,
      tipos: [{ id: 1, nombre: 'Casas', color: '#16a34a' }],
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Editar mapa' }))
    await user.click(screen.getByRole('button', { name: 'Tocar el 1' }))
    await user.selectOptions(screen.getByLabelText('Tipo'), 'Casas')
    expect(rpc).toHaveBeenCalledWith('asignar_tipo_territorio', { p_numero: 1, p_tipo_id: 1 })
    expect(await screen.findByText('Territorio 1: Casas.')).toBeInTheDocument()
  })
})
