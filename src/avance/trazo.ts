/** Lo que se va pintando mientras el dedo no se levanta. */
export type Trazo = {
  /** Las manzanas por las que pasó, en orden. */
  claves: string[]
  /** Si pinta (true) o borra (false). null: arrancó sobre una hecha y todavía no se sabe qué quiere. */
  hechas: boolean | null
}

export const SIN_TRAZO: Trazo = { claves: [], hechas: null }

/**
 * El dedo pasa por una manzana. Si arrancó en una que falta, pinta. Si arrancó en una hecha, decide la segunda:
 * casi siempre es alguien que sigue pintando desde donde había quedado, y no quiere borrar esa.
 */
export function pasarPor(trazo: Trazo, clave: string, estaHecha: (clave: string) => boolean): Trazo {
  if (trazo.claves.includes(clave)) return trazo
  const claves = [...trazo.claves, clave]
  if (trazo.hechas !== null) return { claves, hechas: trazo.hechas }
  if (!estaHecha(clave)) return { claves, hechas: true }
  return { claves, hechas: claves.length === 1 ? null : false }
}

/** Qué cambia al levantar el dedo. Si solo tocó una hecha, la borra. */
export function levantar(trazo: Trazo, estaHecha: (clave: string) => boolean): { claves: string[]; hechas: boolean } {
  const hechas = trazo.hechas ?? false
  return { claves: trazo.claves.filter((c) => estaHecha(c) !== hechas), hechas }
}
