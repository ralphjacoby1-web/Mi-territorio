import { estaHecha } from './avance'
import type { TerritorioEnSalida } from './useAvance'
import { useAvance } from './useAvance'

/** Cuántas manzanas se hicieron en cada territorio. */
export function Resumen({ territorios }: { territorios: TerritorioEnSalida[] }) {
  return (
    <ul aria-label="Resumen por territorio" className="flex flex-col gap-3">
      {territorios.map(({ territorio, total, hechas, manzanas }) => {
        const enteras = manzanas.filter((m) => estaHecha(m, hechas))
        const sueltas = hechas.size - enteras.reduce((n, m) => n + m.cuadras.length, 0)
        return (
          <li key={territorio.id} className="text-lg">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-semibold">Territorio {territorio.numero}</span>{' '}
              <span className="text-suave">
                {total > 0 && hechas.size === total ? 'Completo' : `${enteras.length} de ${manzanas.length} manzanas${sueltas > 0 ? ` y ${sueltas} ${sueltas === 1 ? 'cuadra' : 'cuadras'}` : ''}`}
              </span>
            </span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-(--relieve-fuerte)">
              <span className="block h-full rounded-full bg-(--hecha)" style={{ width: `${total ? (100 * hechas.size) / total : 0}%` }} />
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** El resumen al cerrar la salida. Si no se marcó nada (o no carga), no molesta. */
export function ResumenAlCerrar({ salidaId, fecha }: { salidaId: number; fecha: string }) {
  const { territorios, sinMandar } = useAvance(salidaId, fecha)
  if (!territorios.some((t) => t.hechas.size > 0)) return null
  return (
    <div>
      <p className="mb-1 text-base font-semibold">Lo que se marcó en el mapa</p>
      <Resumen territorios={territorios} />
      {sinMandar > 0 && <p className="mt-2 text-base">Todavía hay marcas sin mandar. Esperá a tener internet antes de cerrar.</p>}
    </div>
  )
}
