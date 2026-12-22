import { useEffect, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { cargarPersonales, type TerritorioPersonal } from '../salidas/salidas'
import { cargarHistorial, type Trabajo } from './historial'

export type Historial = { trabajos: Trabajo[]; personales: TerritorioPersonal[] }

/** Las salidas en las que se trabajó un territorio y quién lo tuvo en forma personal. null mientras carga. */
export function useHistorial(territorioId: number): { historial: Historial | null; error: boolean } {
  const { client } = useAuth()
  const [historial, setHistorial] = useState<Historial | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let vigente = true
    Promise.all([cargarHistorial(client, territorioId), cargarPersonales(client, true)]).then(
      ([trabajos, personales]) => vigente && setHistorial({ trabajos, personales: personales.filter((p) => p.territorio_id === territorioId) }),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client, territorioId])

  return { historial, error }
}
