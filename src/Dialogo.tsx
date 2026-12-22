import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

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
      className="dialogo-fondo app-texto fixed inset-0 z-[1300] flex items-end justify-center bg-black/40 backdrop-blur-[6px] compu:items-center compu:p-6"
    >
      <div
        ref={ventana}
        role={confirmar ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={`dialogo flex max-h-[calc(100dvh-28px)] w-full flex-col overflow-hidden rounded-t-[2.5rem] bg-tarjeta shadow-(--sombra) outline-none compu:max-h-full compu:rounded-[2.5rem] ${ANCHOS[ancho]}`}
      >
        <header className="flex shrink-0 items-start gap-3 pt-6 pr-5 pb-2 pl-7">
          <h2 id={id} className="min-w-0 flex-1 pt-1 text-[1.75rem] leading-[1.12] font-medium tracking-[-0.025em] text-balance break-words">
            {titulo}
          </h2>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onCerrar}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-relieve outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-(--yo)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div className="ventana-contenido min-h-0 overflow-y-auto overscroll-contain px-7 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
