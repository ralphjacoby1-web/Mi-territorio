import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { Dialogo } from './Dialogo'

function Prueba() {
  const [abierta, setAbierta] = useState(false)
  const [pregunta, setPregunta] = useState(false)
  return (
    <>
      <button onClick={() => setAbierta(true)}>Abrir</button>
      {abierta && (
        <Dialogo titulo="Nueva salida" onCerrar={() => setAbierta(false)}>
          <button onClick={() => setPregunta(true)}>Guardar</button>
          {pregunta && (
            <Dialogo titulo="¿Seguro?" confirmar onCerrar={() => setPregunta(false)}>
              Pensalo bien.
            </Dialogo>
          )}
        </Dialogo>
      )}
    </>
  )
}

it('deja quieto lo de atrás, y Escape cierra de a una', async () => {
  const user = userEvent.setup()
  render(<Prueba />)
  const abrir = screen.getByRole('button', { name: 'Abrir' })
  await user.click(abrir)
  expect(screen.getByRole('dialog', { name: 'Nueva salida' })).toHaveFocus()
  expect(abrir.closest('[inert]')).not.toBeNull()

  await user.click(screen.getByRole('button', { name: 'Guardar' }))
  expect(screen.getByRole('alertdialog', { name: '¿Seguro?' }).closest('[inert]')).toBeNull()
  expect(screen.getByRole('dialog').closest('[inert]')).not.toBeNull()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(screen.getByRole('dialog').closest('[inert]')).toBeNull()

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(abrir.closest('[inert]')).toBeNull()
  expect(abrir).toHaveFocus()
})
