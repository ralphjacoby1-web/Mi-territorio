import { useEffect, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { cargarCalles, esquinasRecomendadas } from '../calles/calles'
import { cargarRed, manzanasDeTerritorio } from '../calles/manzanas'
import { sumarDias } from '../planilla/planilla'
import { cargarSalidas, hoyLocal, type Salida } from '../salidas/salidas'
import type { Territorio } from './territorios'

/** Hasta cuándo se busca la próxima salida de un territorio. */
const DIAS_ADELANTE = 13

export type DatosFicha = {
  /** La próxima salida en la que está. Al conductor le interesa solo la suya. */
  salida: Salida | null
  manzanas: number | null
  /** La esquina que conviene para juntarse. */
  esquina: { nombre: string; lat: number; lng: number } | null
}

/** Lo que la ficha muestra además del historial. Si algo no se puede traer, ese dato no aparece. */
export function useDatosFicha({ id, limite }: Territorio, soloMias: boolean): DatosFicha {
  const { client } = useAuth()
  const [salida, setSalida] = useState<Salida | null>(null)
  const [manzanas, setManzanas] = useState<number | null>(null)
  const [esquina, setEsquina] = useState<DatosFicha['esquina']>(null)

  useEffect(() => {
    let vigente = true
    const hoy = hoyLocal()
    cargarSalidas(client, { desde: hoy, hasta: sumarDias(hoy, DIAS_ADELANTE), soloMias })
      .then((salidas) => vigente && setSalida(salidas.find((s) => !s.cerrada && s.territorios.some((t) => t.id === id)) ?? null))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [client, id, soloMias])

  useEffect(() => {
    let vigente = true
    cargarRed()
      .then((red) => vigente && setManzanas(manzanasDeTerritorio(limite, red).length))
      .catch(() => {})
    cargarCalles()
      .then((calles) => vigente && setEsquina(esquinasRecomendadas([limite], calles, 1)[0] ?? null))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [limite])

  return { salida, manzanas, esquina }
}
