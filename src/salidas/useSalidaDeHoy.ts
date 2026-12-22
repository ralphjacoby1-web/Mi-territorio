import { useEffect, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { cargarSalidas, hoyLocal, leerMisSalidas, llevaTerritorios, type Salida } from './salidas'

/** La salida que la persona conduce hoy y todavía no cerró. Sin internet, la última que se guardó. */
export function useSalidaDeHoy(alFrente: boolean): Salida | null {
  const auth = useAuth()
  const { client } = auth
  const usuarioId = auth.estado === 'con-sesion' ? auth.perfil.id : ''
  const [salida, setSalida] = useState<Salida | null>(null)

  // Se vuelve a pedir al cerrar una ventana: ahí se pudo cerrar la salida o cambiar el lugar.
  useEffect(() => {
    if (!alFrente || !usuarioId) return
    let vigente = true
    const hoy = hoyLocal()
    const poner = (salidas: Salida[]) => vigente && setSalida(salidas.find((s) => s.fecha === hoy && !s.cerrada && llevaTerritorios(s)) ?? null)
    cargarSalidas(client, { desde: hoy, hasta: hoy, soloMias: true }).then(poner, () => poner(leerMisSalidas(usuarioId) ?? []))
    return () => {
      vigente = false
    }
  }, [client, usuarioId, alFrente])

  return salida
}
