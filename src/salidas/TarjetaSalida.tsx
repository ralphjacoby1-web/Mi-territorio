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
      className={`${tarjeta} ${elegida ? 'contraste' : ''}`}
    >
      <p className="font-titulo text-2xl leading-tight font-medium tracking-tight">
        {horaCorta(salida.hora)}
        {mostrarConductor && <span className="font-semibold"> · {salida.conductor}</span>}
      </p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-lg">
        <dt className="text-suave">Encuentro</dt>
        <dd>
          {salida.por_telefono ? (
            'Por Zoom'
          ) : salida.lugar ? (
            <>
              {salida.lugar.nombre}
              {salida.lugar.direccion && <span className="text-suave"> · {salida.lugar.direccion}</span>}
            </>
          ) : (
            'Sin lugar todavía'
          )}
        </dd>
        <dt className="text-suave">Grupos</dt>
        <dd>{salida.toda_congregacion ? 'Toda la congregación' : salida.grupos.length ? salida.grupos.map((g) => g.nombre).join(', ') : 'Sin grupos'}</dd>
        <dt className="text-suave">Territorios</dt>
        <dd className="font-semibold">{salida.por_telefono ? 'Teléfono' : salida.territorios.length ? salida.territorios.map((t) => t.numero).join(', ') : 'Sin asignar'}</dd>
        {noTrabajados.length > 0 && (
          <>
            <dt className="text-suave">Sin trabajar</dt>
            <dd>{noTrabajados.map((t) => t.numero).join(', ')}</dd>
          </>
        )}
      </dl>
      {children}
    </article>
  )
}
