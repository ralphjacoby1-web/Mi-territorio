import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { MapaTerritorios } from '../mapa/MapaTerritorios'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'

type Estado = { tipo: 'cargando' } | { tipo: 'error' } | { tipo: 'listo'; territorios: Territorio[] }

export function MapaPage() {
  const auth = useAuth()
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [enfocado, setEnfocado] = useState<number | null>(null)
  const [buscado, setBuscado] = useState('')
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    let vigente = true
    cargarTerritorios(auth.client)
      .then((territorios) => vigente && setEstado({ tipo: 'listo', territorios }))
      .catch(() => vigente && setEstado({ tipo: 'error' }))
    return () => {
      vigente = false
    }
  }, [auth.client])

  function buscar(e: FormEvent) {
    e.preventDefault()
    if (estado.tipo !== 'listo') return
    const numero = Number(buscado)
    if (estado.territorios.some((t) => t.numero === numero)) {
      setEnfocado(numero)
      setAviso('')
    } else {
      setAviso(`No hay un territorio ${buscado}.`)
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Mapa de territorios</h1>
          {estado.tipo === 'listo' && (
            <p className="text-lg text-neutral-600 dark:text-neutral-400">
              {estado.territorios.length} territorios
              {enfocado != null ? ` · viendo el ${enfocado}` : ''}
            </p>
          )}
        </div>
        <Link to="/" className="text-lg underline">
          Volver al inicio
        </Link>
      </div>

      {estado.tipo === 'cargando' && <p role="status" className="text-xl">Cargando territorios…</p>}
      {estado.tipo === 'error' && (
        <p role="alert" className="text-xl text-red-700 dark:text-red-400">
          No se pudieron cargar los territorios. Revisá la conexión y volvé a entrar.
        </p>
      )}
      {estado.tipo === 'listo' && estado.territorios.length === 0 && (
        <p className="text-xl">Tu congregación todavía no tiene territorios cargados.</p>
      )}
      {estado.tipo === 'listo' && estado.territorios.length > 0 && (
        <>
          <form onSubmit={buscar} className="mb-3 flex flex-wrap gap-2">
            <label htmlFor="buscar-territorio" className="sr-only">
              Número de territorio
            </label>
            <input
              id="buscar-territorio"
              inputMode="numeric"
              placeholder="Número de territorio"
              value={buscado}
              onChange={(e) => setBuscado(e.target.value)}
              className="w-48 rounded-full border border-neutral-300 px-4 py-2 text-lg dark:border-neutral-700 dark:bg-neutral-900"
            />
            <button type="submit" className="rounded-full bg-neutral-900 px-5 py-2 text-lg font-medium text-white dark:bg-neutral-50 dark:text-neutral-900">
              Ver
            </button>
            {enfocado != null && (
              <button
                type="button"
                onClick={() => setEnfocado(null)}
                className="rounded-full border border-neutral-300 px-5 py-2 text-lg dark:border-neutral-700"
              >
                Ver todos
              </button>
            )}
          </form>
          {aviso && <p className="mb-2 text-lg text-red-700 dark:text-red-400">{aviso}</p>}
          <MapaTerritorios territorios={estado.territorios} enfocado={enfocado} onElegir={setEnfocado} />
        </>
      )}
    </>
  )
}
