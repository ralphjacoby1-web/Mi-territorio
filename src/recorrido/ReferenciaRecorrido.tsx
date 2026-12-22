import { DEGRADE_RECORRIDO } from '../avance/colores'

/** Explica los colores de las flechas. Queda sobre el mapa mientras se ve el recorrido. */
export function ReferenciaRecorrido() {
  return (
    <p className="vidrio flex h-12 items-center gap-2.5 rounded-full px-4 text-base font-semibold whitespace-nowrap">
      Arranca
      <span aria-hidden="true" className="flex h-3 w-16 items-center justify-around rounded-full" style={{ background: DEGRADE_RECORRIDO }}>
        {[0, 1, 2].map((i) => (
          <svg key={i} viewBox="0 0 10 10" className="size-2 fill-white">
            <path d="M1 0 10 5 1 10 3 5z" />
          </svg>
        ))}
      </span>
      <span className="sr-only">con un color y</span>
      Termina
    </p>
  )
}
