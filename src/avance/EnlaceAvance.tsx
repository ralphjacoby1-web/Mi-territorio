import { Link } from 'react-router'
import { boton } from '../salidas/estilos'
import type { Salida } from '../salidas/salidas'

/** Lleva a la pantalla de cuadras de una salida. */
export function EnlaceAvance({ salida, children }: { salida: Salida; children: string }) {
  if (salida.por_telefono || salida.territorios.length === 0) return null
  return (
    <Link to={`/salida/${salida.fecha}/${salida.id}`} className={`${boton} mt-3 mr-2 inline-flex items-center`}>
      {children}
    </Link>
  )
}
