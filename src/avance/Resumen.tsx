import type { TerritorioEnSalida } from './useAvance'
import { useAvance } from './useAvance'

/** Cuántas cuadras se hicieron y cuántas faltan, por territorio. */
export function Resumen({ territorios }: { territorios: TerritorioEnSalida[] }) {
  return (
    <ul aria-label="Resumen de cuadras" className="flex flex-col gap-2">
      {territorios.map(({ territorio, total, hechas, manzanas }) => {
        const faltan = total - hechas.size
        const listas = manzanas.filter((m) => m.cuadras.every((c) => hechas.has(`${m.clave}/${c.clave}`))).length
        return (
          <li key={territorio.id} className="text-lg">
            <span className="font-semibold">Territorio {territorio.numero}:</span>{' '}
            {faltan === 0 ? 'completo ✓' : `${hechas.size} de ${total} cuadras hechas, ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`}`}
            {faltan > 0 && <span className="text-neutral-600 dark:text-neutral-400"> ({listas} de {manzanas.length} manzanas completas)</span>}
            <span className="mt-1 block h-2 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
              <span className="block h-full bg-green-600" style={{ width: `${total ? (100 * hechas.size) / total : 0}%` }} />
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
      <p className="mb-1 text-lg font-medium">Lo que se marcó en el mapa</p>
      <Resumen territorios={territorios} />
      {sinMandar > 0 && <p className="mt-2 text-base">Todavía hay marcas sin mandar. Esperá a tener internet antes de cerrar.</p>}
    </div>
  )
}
