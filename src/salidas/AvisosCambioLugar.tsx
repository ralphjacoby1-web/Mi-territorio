import { useEffect, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { cargarCambiosDeLugar, marcarAvisoVisto, type AvisoCambioLugar } from './avisos'
import { textoDeError } from './salidas'
import { boton } from './estilos'

/** Le muestra al encargado los lugares de encuentro que cambiaron los conductores, hasta que toca "Enterado". */
export function AvisosCambioLugar() {
  const { client } = useAuth()
  const [avisos, setAvisos] = useState<AvisoCambioLugar[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let vigente = true
    const cargar = () => {
      if (document.visibilityState === 'hidden') return
      cargarCambiosDeLugar(client)
        .then((a) => vigente && setAvisos(a))
        .catch(() => {})
    }
    cargar()
    // La app instalada queda abierta de fondo: al volver a ella se fija si hay avisos nuevos.
    document.addEventListener('visibilitychange', cargar)
    return () => {
      vigente = false
      document.removeEventListener('visibilitychange', cargar)
    }
  }, [client])

  async function enterado(id: number) {
    setError('')
    try {
      await marcarAvisoVisto(client, id)
      setAvisos((as) => as.filter((a) => a.id !== id))
    } catch (err) {
      setError(textoDeError(err))
    }
  }

  if (avisos.length === 0) return null
  return (
    <section aria-label="Cambios de lugar de encuentro" className="mb-5 rounded-2xl bg-amber-100 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      <h2 className="text-xl font-bold">Cambios de lugar de encuentro</h2>
      <ul className="mt-2 flex flex-col gap-3">
        {avisos.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-lg">
            <span className="min-w-0 flex-1 basis-64">{a.mensaje}</span>
            <button type="button" onClick={() => void enterado(a.id)} className={`${boton} border-amber-700 hover:bg-amber-200 dark:border-amber-500 dark:hover:bg-amber-900`}>
              Enterado
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-lg text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </section>
  )
}
