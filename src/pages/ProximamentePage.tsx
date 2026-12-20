import { Link } from 'react-router'
import type { OpcionMenu } from '../menu'

/** Lugar reservado para las pantallas que llegan en las próximas entregas. */
export function ProximamentePage({ opcion }: { opcion: OpcionMenu }) {
  return (
    <>
      <h1 className="mb-3 text-3xl font-bold">{opcion.titulo}</h1>
      <p className="mb-6 text-xl text-neutral-600 dark:text-neutral-400">
        Esta pantalla llega en la entrega {opcion.entrega}.
      </p>
      <Link to="/" className="inline-block rounded-full bg-neutral-900 px-6 py-3 text-lg font-medium text-white dark:bg-neutral-50 dark:text-neutral-900">
        Volver al inicio
      </Link>
    </>
  )
}
