import { elegirTema, useTema } from './tema'

/** Botón para pasar de modo claro a oscuro y al revés. */
export function BotonTema({ className = '' }: { className?: string }) {
  const esquema = useTema()
  const siguiente = esquema === 'dark' ? 'light' : 'dark'
  const texto = siguiente === 'light' ? 'Modo claro' : 'Modo oscuro'
  return (
    <button
      type="button"
      onClick={() => elegirTema(siguiente)}
      aria-label={`Pasar a ${texto.toLowerCase()}`}
      title={`Pasar a ${texto.toLowerCase()}`}
      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-neutral-300 px-4 py-3 text-lg font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900 ${className}`}
    >
      <span aria-hidden="true">{siguiente === 'light' ? <Sol /> : <Luna />}</span>
      <span className="hidden sm:inline">{texto}</span>
    </button>
  )
}

export function Sol() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  )
}

export function Luna() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  )
}
