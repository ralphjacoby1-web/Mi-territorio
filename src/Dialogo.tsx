import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icono } from './Iconos'

const ANCHOS = { chico: 'compu:max-w-md', mediano: 'compu:max-w-xl', grande: 'compu:max-w-6xl' }

/**
 * Una ventana encima de todo lo demás: oscurece lo de atrás y lo deja quieto hasta que se cierra.
 * En la compu va en el medio; en el celular sube desde abajo.
 * Tocar afuera no la cierra, para no perder lo que se estaba escribiendo.
 */
export function Dialogo({
  titulo,
  onCerrar,
  ancho = 'mediano',
  confirmar = false,
  children,
}: {
  titulo: string
  onCerrar: () => void
  ancho?: keyof typeof ANCHOS
  /** Es una pregunta que hay que contestar. */
  confirmar?: boolean
  children: ReactNode
}) {
  const fondo = useRef<HTMLDivElement>(null)
  const ventana = useRef<HTMLDivElement>(null)
  const cerrar = useRef(onCerrar)
  const id = useId()

  useEffect(() => {
    cerrar.current = onCerrar
  })

  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    // Lo que ya estaba queda sin poder tocarse ni recorrerse con el teclado, también otra ventana de abajo.
    const quietos = [...document.body.children].filter((e) => e !== fondo.current && !e.hasAttribute('inert'))
    quietos.forEach((e) => e.setAttribute('inert', ''))
    ventana.current?.focus({ preventScroll: true })
    const alTeclear = (e: KeyboardEvent) => {
      // Si hay otra encima, la tecla es para esa.
      if (e.key === 'Escape' && !fondo.current?.hasAttribute('inert')) cerrar.current()
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      quietos.forEach((e) => e.removeAttribute('inert'))
      antes?.focus?.({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div
      ref={fondo}
      className="dialogo-fondo app-texto fixed inset-0 z-[1300] flex items-end justify-center bg-black/35 p-2 compu:items-center compu:p-6"
    >
      <div
        ref={ventana}
        role={confirmar ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={`dialogo manija flex max-h-[calc(100dvh-40px)] w-full flex-col overflow-hidden rounded-[38px] bg-(--hoja) pt-2 shadow-(--sombra) outline-none backdrop-blur-2xl compu:max-h-full compu:rounded-[32px] compu:pt-0 ${ANCHOS[ancho]}`}
      >
        <header className="flex shrink-0 items-start gap-3 pt-3 pr-4 pb-2 pl-6 compu:pt-5 compu:pr-5">
          <h2 id={id} className="min-w-0 flex-1 pt-1.5 titulo-tarjeta text-balance break-words">
            {titulo}
          </h2>
          <button type="button" aria-label="Cerrar" onClick={onCerrar} className="redondo-gris">
            <Icono de="cruz" className="size-[21px]" grosor={2.6} />
          </button>
        </header>
        <div className="ventana-contenido min-h-0 overflow-y-auto overscroll-contain px-6 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))] compu:pb-6">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
