import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

const CLAVE = 'mi-territorio:panel-edicion'
const MARGEN = 8

type Guardado = { x: number; y: number; chico: boolean }

function leer(): Guardado | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Guardado | null
    return v && typeof v.x === 'number' && typeof v.y === 'number' ? v : null
  } catch {
    return null
  }
}

/**
 * Un cuadro chico encima del mapa que se arrastra desde su barra de título
 * y se puede achicar para que quede solo la barra. Recuerda dónde quedó.
 */
export function PanelFlotante({ titulo, acciones, children }: { titulo: string; acciones?: ReactNode; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => leer())
  const [chico, setChico] = useState(() => leer()?.chico ?? false)
  const arrastre = useRef<{ dx: number; dy: number } | null>(null)

  // La primera vez va arriba a la derecha.
  useEffect(() => {
    if (pos || !panel.current) return
    const padre = panel.current.offsetParent as HTMLElement | null
    const ancho = padre?.clientWidth ?? window.innerWidth
    setPos({ x: Math.max(MARGEN, ancho - panel.current.offsetWidth - MARGEN), y: MARGEN })
  }, [pos])

  // Si cambia el tamaño de la pantalla, que no quede afuera.
  useEffect(() => {
    const ajustar = () => setPos((p) => (p ? dentro(p) : p))
    window.addEventListener('resize', ajustar)
    return () => window.removeEventListener('resize', ajustar)
  })

  useEffect(() => {
    if (!pos) return
    try {
      localStorage.setItem(CLAVE, JSON.stringify({ ...pos, chico }))
    } catch {
      // Sin almacenamiento, el panel vuelve a su lugar la próxima vez.
    }
  }, [pos, chico])

  function dentro(p: { x: number; y: number }) {
    const el = panel.current
    const padre = el?.offsetParent as HTMLElement | null
    if (!el || !padre) return p
    return {
      x: Math.min(Math.max(MARGEN, p.x), Math.max(MARGEN, padre.clientWidth - el.offsetWidth - MARGEN)),
      y: Math.min(Math.max(MARGEN, p.y), Math.max(MARGEN, padre.clientHeight - el.offsetHeight - MARGEN)),
    }
  }

  function empezar(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button') || !panel.current) return
    const r = panel.current.getBoundingClientRect()
    arrastre.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function mover(e: ReactPointerEvent<HTMLDivElement>) {
    const a = arrastre.current
    const padre = panel.current?.offsetParent as HTMLElement | null
    if (!a || !padre) return
    const base = padre.getBoundingClientRect()
    setPos(dentro({ x: e.clientX - base.left - a.dx, y: e.clientY - base.top - a.dy }))
  }
  function soltar(e: ReactPointerEvent<HTMLDivElement>) {
    arrastre.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={titulo}
      className="absolute z-[1100] w-[min(320px,calc(100vw-16px))] overflow-hidden rounded-2xl border border-neutral-300 bg-white/95 text-neutral-900 shadow-xl backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95 dark:text-neutral-50"
      style={{ left: pos?.x ?? MARGEN, top: pos?.y ?? MARGEN, visibility: pos ? 'visible' : 'hidden' }}
    >
      <div
        className="flex cursor-move touch-none items-center gap-2 border-b border-neutral-200 py-1 pr-1 pl-3 select-none dark:border-neutral-700"
        onPointerDown={empezar}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      >
        <span aria-hidden="true" className="text-neutral-400">
          ⠿
        </span>
        <p className="min-w-0 flex-1 truncate text-base font-semibold">{titulo}</p>
        <button
          type="button"
          aria-expanded={!chico}
          aria-label={chico ? 'Agrandar el panel' : 'Achicar el panel'}
          onClick={() => setChico((c) => !c)}
          className="flex size-10 items-center justify-center rounded-full text-xl hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          {chico ? '▢' : '–'}
        </button>
        {acciones}
      </div>
      {!chico && <div className="max-h-[70vh] overflow-y-auto p-3">{children}</div>}
    </div>
  )
}
