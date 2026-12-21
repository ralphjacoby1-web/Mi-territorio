import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { BotonTema } from './BotonTema'
import { aplicarTema } from './tema'

describe('botón de modo claro/oscuro', () => {
  it('cambia el modo y lo recuerda', async () => {
    // El sistema de prueba está en modo oscuro (matchMedia de light da false).
    aplicarTema()
    expect(document.documentElement).toHaveClass('dark')
    render(<BotonTema />)
    const user = userEvent.setup()

    await user.click(screen.getByRole('button', { name: 'Pasar a modo claro' }))
    expect(document.documentElement).not.toHaveClass('dark')
    expect(localStorage.getItem('mi-territorio:tema')).toBe('light')

    await user.click(screen.getByRole('button', { name: 'Pasar a modo oscuro' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('mi-territorio:tema')).toBe('dark')
  })
})
