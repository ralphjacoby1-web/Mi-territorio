import type { ReactNode } from 'react'
import { horaCorta, type Salida } from './salidas'
import { tarjeta } from './estilos'

/** Una salida: hora, conductor, lugar, grupos y territorios. */
export function TarjetaSalida({
  salida,
  mostrarConductor = true,
  elegida = false,
  children,
}: {
  salida: Salida
  mostrarConductor?: boolean
  elegida?: boolean
  children?: ReactNode
}) {
  const noTrabajados = salida.cerrada ? salida.territorios.filter((t) => t.trabajado === false) : []
  return (
    <article
      aria-label={`Salida de las ${horaCorta(salida.hora)}`}
      className={`${tarjeta} ${elegida ? 'border-violet-600 ring-2 ring-violet-600 dark:border-violet-500' : ''}`}
    >
      <p className="text-2xl font-bold">
        {horaCorta(salida.hora)}
        {mostrarConductor && <span className="font-semibold"> · {salida.conductor}</span>}
      </p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-lg">
        <dt className="text-neutral-600 dark:text-neutral-400">Encuentro</dt>
        <dd>
          {salida.por_telefono ? (
            'Por Zoom'
          ) : salida.lugar ? (
            <>
              {salida.lugar.nombre}
              {salida.lugar.direccion && <span className="text-neutral-600 dark:text-neutral-400"> · {salida.lugar.direccion}</span>}
            </>
          ) : (
            'Sin lugar todavía'
          )}
        </dd>
        <dt className="text-neutral-600 dark:text-neutral-400">Grupos</dt>
        <dd>{salida.toda_congregacion ? 'Toda la congregación' : salida.grupos.length ? salida.grupos.map((g) => g.nombre).join(', ') : 'Sin grupos'}</dd>
        <dt className="text-neutral-600 dark:text-neutral-400">Territorios</dt>
        <dd className="font-semibold">{salida.por_telefono ? 'Teléfono' : salida.territorios.length ? salida.territorios.map((t) => t.numero).join(', ') : 'Sin asignar'}</dd>
        {noTrabajados.length > 0 && (
          <>
            <dt className="text-neutral-600 dark:text-neutral-400">Sin trabajar</dt>
            <dd>{noTrabajados.map((t) => t.numero).join(', ')}</dd>
          </>
        )}
      </dl>
      {children}
    </article>
  )
}
