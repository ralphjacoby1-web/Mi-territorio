import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { alCambiarAvisos, contarPendientes } from './avisos'

const CADA_MS = 60_000

/** Cuántos avisos pendientes tiene el encargado, para el número de la campanita del menú. */
export function usePendientes(activo: boolean): number {
  const { client } = useAuth()
  const { pathname } = useLocation()
  const [pendientes, setPendientes] = useState(0)

  // Cuenta de nuevo al cambiar de pantalla, al volver a la app y cada minuto.
  useEffect(() => {
    if (!activo) return
    let vigente = true
    const contar = () => {
      if (document.visibilityState === 'hidden') return
      // Sin internet queda el último número.
      contarPendientes(client).then(
        (n) => vigente && setPendientes(n),
        () => {},
      )
    }
    contar()
    const reloj = setInterval(contar, CADA_MS)
    document.addEventListener('visibilitychange', contar)
    const soltar = alCambiarAvisos(contar)
    return () => {
      vigente = false
      clearInterval(reloj)
      document.removeEventListener('visibilitychange', contar)
      soltar()
    }
  }, [activo, client, pathname])

  return pendientes
}
