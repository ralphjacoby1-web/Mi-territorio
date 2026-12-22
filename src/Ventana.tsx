import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useCompu } from './compu'
import { Icono } from './Iconos'

export type Medida = 'angosta' | 'media' | 'ancha'

const ANCHOS: Record<Medida, string> = {
  angosta: 'compu:w-[min(452px,calc(100vw-var(--menu-costado)-32px))]',
  media: 'compu:w-[min(840px,calc(100vw-var(--menu-costado)-32px))]',
  ancha: 'compu:w-[min(1080px,calc(100vw-var(--menu-costado)-32px))]',
}
/** Lo que siempre queda a la vista de una ventana que se arrastra. */
const VISIBLE = 80

/**
 * Una pantalla abierta encima del mapa, que se sigue viendo atrás. En el celular es una hoja que sube desde abajo,
 * con el menú flotando encima; en la compu, un panel al lado del menú que se arrastra desde el título.
 */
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
      {/* En el celular lo que asoma del mapa no se toca: sería fácil perder lo que se está haciendo. */}
      {!compu && <div aria-hidden="true" className="fixed inset-0 z-[790]" />}
      <div
        ref={ventana}
        role="dialog"
        aria-label={titulo}
        tabIndex={-1}
        className={`ventana vidrio sobre-vidrio manija fixed inset-x-2 top-11 bottom-2 z-[800] flex flex-col overflow-hidden rounded-[38px] pt-2 outline-none compu:inset-x-auto compu:top-4 compu:bottom-4 compu:left-[calc(var(--menu-costado)+16px)] compu:rounded-[32px] compu:pt-0 ${ANCHOS[medida]}`}
        style={pos ? { left: pos.x, top: pos.y, bottom: 'auto', height: 'calc(100dvh - 32px)' } : undefined}
      >
        <header
          className="flex shrink-0 items-center gap-3 pt-2 pr-4 pb-3 pl-5 select-none compu:cursor-move compu:touch-none compu:pt-5 compu:pl-6"
          onPointerDown={empezar}
          onPointerMove={mover}
          onPointerUp={soltar}
          onPointerCancel={soltar}
        >
          <h1 className="min-w-0 flex-1 titulo-pantalla">{titulo}</h1>
          <Link to="/" aria-label="Cerrar la ventana" title="Cerrar" className="redondo-gris">
            <Icono de="cruz" className="size-[21px]" grosor={2.6} />
          </Link>
        </header>
        <div className="ventana-contenido min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-0.5 pb-[calc(var(--menu-abajo)+16px)] compu:px-[18px] compu:pb-[18px]">{children}</div>
      </div>
    </>
  )
}
