import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useCompu } from './compu'

export type Medida = 'angosta' | 'ancha'

const ANCHOS: Record<Medida, string> = {
  angosta: 'compu:w-[min(620px,calc(100vw-var(--menu-costado)-24px))]',
  ancha: 'compu:w-[min(1080px,calc(100vw-var(--menu-costado)-24px))]',
}
/** Lo que siempre queda a la vista de una ventana que se arrastra. */
const VISIBLE = 80

/** Una pantalla abierta encima del mapa. Se cierra con la cruz y en la compu se arrastra desde el título. */
export function Ventana({ titulo, medida = 'angosta', children }: { titulo: string; medida?: Medida; children: ReactNode }) {
  const ventana = useRef<HTMLDivElement>(null)
  const compu = useCompu()
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const arrastre = useRef<{ dx: number; dy: number } | null>(null)

  useEffect(() => {
    ventana.current?.focus({ preventScroll: true })
  }, [])

  // Si cambia el tamaño de la pantalla vuelve a su lugar, así nunca queda afuera.
  useEffect(() => {
    const volver = () => setPos(null)
    window.addEventListener('resize', volver)
    return () => window.removeEventListener('resize', volver)
  }, [])

  function empezar(e: PointerEvent<HTMLElement>) {
    if (!compu || e.button !== 0 || (e.target as HTMLElement).closest('a') || !ventana.current) return
    const r = ventana.current.getBoundingClientRect()
    arrastre.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function mover(e: PointerEvent<HTMLElement>) {
    const a = arrastre.current
    const ancho = ventana.current?.offsetWidth
    if (!a || !ancho) return
    setPos({
      x: Math.min(Math.max(VISIBLE - ancho, e.clientX - a.dx), window.innerWidth - VISIBLE),
      y: Math.min(Math.max(0, e.clientY - a.dy), window.innerHeight - VISIBLE),
    })
  }
  const soltar = () => {
    arrastre.current = null
  }

  return (
    <>
      {/* Atenúa el mapa: mientras hay una ventana abierta, no se toca. */}
      <div aria-hidden="true" className="fixed inset-0 z-[790] bg-black/15 dark:bg-black/45" />
      <div
        ref={ventana}
        role="dialog"
        aria-label={titulo}
        tabIndex={-1}
        className={`ventana fixed inset-x-2 top-2 z-[800] flex h-[calc(100dvh-var(--menu-abajo)-20px)] flex-col overflow-hidden sobre-vidrio rounded-[2.5rem] border border-(--vidrio-borde) bg-(--ventana) shadow-(--sombra) backdrop-blur-2xl outline-none compu:inset-x-auto compu:top-4 compu:right-4 compu:h-auto compu:min-h-[min(560px,calc(100dvh-32px))] compu:max-h-[calc(100dvh-32px)] ${ANCHOS[medida]}`}
        style={pos ? { left: pos.x, top: pos.y, right: 'auto' } : undefined}
      >
        <header
          className="flex shrink-0 items-center gap-3 pt-4 pr-4 pb-1 pl-5 select-none sm:pt-5 sm:pr-5 sm:pl-7 compu:cursor-move compu:touch-none"
          onPointerDown={empezar}
          onPointerMove={mover}
          onPointerUp={soltar}
          onPointerCancel={soltar}
        >
          <h1 className="min-w-0 flex-1 text-3xl leading-tight font-medium tracking-[-0.03em] sm:text-4xl">{titulo}</h1>
          <Link
            to="/"
            aria-label="Cerrar la ventana"
            title="Cerrar"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-tarjeta outline-none hover:bg-relieve focus-visible:ring-2 focus-visible:ring-(--yo)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </Link>
        </header>
        {/* Adentro no hay menú que esquivar. */}
        <div className="ventana-contenido min-h-0 overflow-y-auto overscroll-contain px-3 pt-4 pb-4 sm:px-6 sm:pb-6">{children}</div>
      </div>
    </>
  )
}
