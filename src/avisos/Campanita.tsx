import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { alCambiarAvisos, contarPendientes } from './avisos'

const CADA_MS = 60_000

/** Campanita del encargado con la cantidad de avisos pendientes; lleva a la bandeja. */
export function Campanita() {
  const { client } = useAuth()
  const { pathname } = useLocation()
  const [pendientes, setPendientes] = useState(0)

  // Cuenta de nuevo al cambiar de pantalla, al volver a la app y cada minuto.
  useEffect(() => {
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
  }, [client, pathname])

  const texto = pendientes === 0 ? 'Avisos: no hay pendientes' : `Avisos: ${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`
  return (
    <Link
      to="/avisos"
      aria-label={texto}
      title={texto}
      className="relative inline-flex size-12 shrink-0 items-center justify-center rounded-full border border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-900"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20.5a2.2 2.2 0 0 0 4 0" />
      </svg>
      {pendientes > 0 && (
        <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 min-w-6 rounded-full bg-red-700 px-1.5 text-center text-sm font-bold leading-6 text-white">
          {pendientes > 99 ? '99+' : pendientes}
        </span>
      )}
    </Link>
  )
}
