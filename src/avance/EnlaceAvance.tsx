import { Accion } from '../Piezas'
import { llevaTerritorios, type Salida } from '../salidas/salidas'

/** Lleva a la pantalla de las manzanas de una salida. */
export function EnlaceAvance({ salida, principal, marcar }: { salida: Salida; principal?: boolean; /** Es quien las va a marcar, no solo a mirar. */ marcar?: boolean }) {
  if (!llevaTerritorios(salida)) return null
  return (
    <Accion icono={marcar ? 'lapiz' : 'mapa'} principal={principal} to={`/salida/${salida.fecha}/${salida.id}`} aria-label={marcar ? 'Marcar manzanas' : 'Ver las manzanas'}>
      {marcar ? 'Marcar' : 'Manzanas'}
    </Accion>
  )
}
