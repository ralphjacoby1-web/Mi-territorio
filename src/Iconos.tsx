import type { ReactNode } from 'react'

/** Dibujo de cada pantalla, para el menú. */
const DIBUJOS: Record<string, ReactNode> = {
  '/': <path d="m9 4.5-5.5 2v13l5.5-2 6 2 5.5-2v-13l-5.5 2zM9 4.5v13M15 6.5v13" />,
  '/salidas': <path d="M5.5 5.5h13A1.5 1.5 0 0 1 20 7v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V7a1.5 1.5 0 0 1 1.5-1.5zM4 10h16M8 3.5v3.5M16 3.5v3.5M9 15l2 2 4-4" />,
  '/planilla': <path d="M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM4 9.5h16M4 14.5h16M10 9.5V20" />,
  '/pedidos': <path d="M20 12.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5.5M17.5 3v7M14 6.5h7M8 13h5M8 16.5h8" />,
  '/avisos': <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20.5a2.2 2.2 0 0 0 4 0" />,
  '/reportes': <path d="M4 4v16h16M8.5 16v-4M13 16V7.5M17.5 16v-6" />,
  '/congregacion': <path d="M12 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6.5 12.5h11M12 9.5v3M6.5 12.5V15M17.5 12.5V15M6.5 20.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5zM17.5 20.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5z" />,
  '/usuarios': <path d="M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />,
  cuenta: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0" />,
}
DIBUJOS['/mis-salidas'] = DIBUJOS['/salidas']

export function Icono({ de, className = 'size-6' }: { de: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {DIBUJOS[de]}
    </svg>
  )
}
