import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import indexHtml from '../../index.html?raw'
import vercel from '../../vercel.json'
import { Rutas } from '../App'
import { conductor, supabaseFalso } from '../test/supabase-falso'
import { AuthProvider } from './AuthProvider'
import { MENSAJES } from './mensajes'

const MINUTO = 60_000
const HORA = 60 * MINUTO
const DIA = 24 * HORA

function abrir(client: SupabaseClient) {
  return render(
    <AuthProvider client={client}>
      <MemoryRouter>
        <Rutas />
      </MemoryRouter>
    </AuthProvider>,
  )
}

const conSesion = () => supabaseFalso({ cuentas: [conductor], sesionDe: conductor.email })
const hace = (ms: number) => localStorage.setItem('mi-territorio:actividad', String(Date.now() - ms))

function enCelular() {
  const original = window.matchMedia
  window.matchMedia = ((q: string) => ({ ...original(q), matches: q.includes('coarse') })) as typeof window.matchMedia
  return () => {
    window.matchMedia = original
  }
}

describe('cierre de sesión por inactividad', () => {
  afterEach(() => vi.useRealTimers())

  it('en la compu, después de 2 horas sin uso pide entrar de nuevo', async () => {
    const { client, auth } = conSesion()
    hace(2 * HORA + MINUTO)
    abrir(client)
    expect(await screen.findByText(MENSAJES.inactividad)).toBeInTheDocument()
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('en el celular aguanta de una semana a la otra, pero no más de 30 días', async () => {
    const volver = enCelular()
    try {
      hace(8 * DIA)
      const { unmount } = abrir(conSesion().client)
      await waitFor(() => expect(screen.getByRole('heading', { name: 'Mapa de territorios' })).toBeInTheDocument())
      unmount()
      hace(31 * DIA)
      abrir(conSesion().client)
      expect(await screen.findByText(MENSAJES.inactividad)).toBeInTheDocument()
    } finally {
      volver()
    }
  })

  it('se cierra sola con la app abierta, y usarla la mantiene', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    abrir(conSesion().client)
    await screen.findByRole('heading', { name: 'Mapa de territorios' })
    await act(() => vi.advanceTimersByTimeAsync(110 * MINUTO))
    fireEvent.pointerDown(document.body)
    await act(() => vi.advanceTimersByTimeAsync(110 * MINUTO))
    expect(screen.getByRole('heading', { name: 'Mapa de territorios' })).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(12 * MINUTO))
    expect(await screen.findByText(MENSAJES.inactividad)).toBeInTheDocument()
  })

  it('al despertar la compu, el primer movimiento no revive una sesión vencida', async () => {
    abrir(conSesion().client)
    await screen.findByRole('heading', { name: 'Mapa de territorios' })
    // El título aparece un instante antes de que se empiece a mirar el uso.
    await waitFor(() => expect(localStorage.getItem('mi-territorio:actividad')).not.toBeNull())
    // La compu durmió: pasó el tiempo pero el reloj de la página no corrió.
    const ahora = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(ahora + 3 * HORA)
    fireEvent.pointerMove(document.body)
    vi.mocked(Date.now).mockRestore()
    expect(await screen.findByText(MENSAJES.inactividad)).toBeInTheDocument()
  })
})

describe('datos en el dispositivo', () => {
  it('al cerrar sesión no quedan nombres ni direcciones, pero sí las cuadras sin mandar', async () => {
    localStorage.setItem('mi-territorio:avance:u-juan:1', '{"noVisitar":[{"direccion":"Totoras 123"}]}')
    localStorage.setItem('mi-territorio:mis-salidas', '{"usuarioId":"u-juan","salidas":[]}')
    localStorage.setItem('mi-territorio:marcas:u-otro:1', '[1]')
    localStorage.setItem('mi-territorio:tema', 'dark')
    abrir(conSesion().client)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Expandir el menú' }))
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    await screen.findByPlaceholderText('Tu usuario')
    expect(Object.keys(localStorage).sort()).toEqual(['mi-territorio:marcas:u-otro:1', 'mi-territorio:tema'])
  })
})

describe('encabezados de seguridad', () => {
  const csp = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy')!.value

  it('la política permite justo el script de index.html (si lo cambiás, actualizá el hash en vercel.json)', async () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(indexHtml)![1]
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script.replaceAll('\r\n', '\n')))
    expect(csp).toContain(`'sha256-${btoa(String.fromCharCode(...new Uint8Array(hash)))}'`)
  })

  it('nadie puede meter la app dentro de otra página', () => {
    expect(csp).toContain("frame-ancestors 'none'")
  })
})
