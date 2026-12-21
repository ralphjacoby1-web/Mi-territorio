import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { avisarCambio, cargarAvisos, resolverAviso, revisarAvisos, type Aviso } from '../avisos/avisos'
import { PlazoTerritorio } from '../avisos/PlazoTerritorio'
import { boton, botonActivo, botonPrincipal, tarjeta } from '../salidas/estilos'
import { textoDeError } from '../salidas/salidas'

const TITULOS: Record<Aviso['tipo'], string> = {
  pedido_extra: 'Pedidos de territorio extra',
  cambio_lugar: 'Cambios de lugar de encuentro',
  personal_vencido: 'Territorios personales',
  sin_trabajar: 'Territorios sin trabajar',
}
/** De lo que hay que responder hoy a lo que puede esperar. */
const ORDEN: Aviso['tipo'][] = ['pedido_extra', 'cambio_lugar', 'personal_vencido', 'sin_trabajar']

/** Bandeja del encargado: lo que necesita atención, hasta marcarlo como resuelto. */
export function AvisosPage() {
  const { client } = useAuth()
  const [resueltos, setResueltos] = useState(false)
  const [avisos, setAvisos] = useState<Aviso[] | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState<number | null>(null)

  const traer = useCallback(async () => setAvisos(await cargarAvisos(client, resueltos)), [client, resueltos])

  useEffect(() => {
    let vigente = true
    const cargar = async () => {
      // Si la revisión falla igual se muestra lo que ya hay.
      await revisarAvisos(client).catch(() => {})
      const lista = await cargarAvisos(client, resueltos)
      if (!vigente) return
      setAvisos(lista)
      setError('')
      avisarCambio()
    }
    cargar().catch(() => vigente && setError('No se pudieron cargar los avisos. Revisá la conexión y volvé a entrar.'))
    // La app instalada queda abierta de fondo: al volver a ella se actualiza.
    const alVolver = () => {
      if (document.visibilityState !== 'hidden') cargar().catch(() => {})
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      vigente = false
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [client, resueltos])

  async function marcar(a: Aviso) {
    setError('')
    setOcupado(a.id)
    try {
      await resolverAviso(client, a.id, !resueltos)
      setAvisos((as) => as?.filter((x) => x.id !== a.id) ?? null)
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setOcupado(null)
    }
  }

  function ver(cuales: boolean) {
    if (cuales === resueltos) return
    setAvisos(null)
    setResueltos(cuales)
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Avisos</h1>
        <Link to="/" className="text-lg underline">
          Volver al inicio
        </Link>
      </div>
      <div role="tablist" aria-label="Qué ver" className="mb-5 flex flex-wrap gap-2">
        <button type="button" role="tab" aria-selected={!resueltos} onClick={() => ver(false)} className={resueltos ? boton : botonActivo}>
          Pendientes
        </button>
        <button type="button" role="tab" aria-selected={resueltos} onClick={() => ver(true)} className={resueltos ? botonActivo : boton}>
          Resueltos
        </button>
      </div>
      {error && (
        <p role="alert" className="mb-3 text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {!avisos && !error && (
        <p role="status" className="text-xl">
          Cargando avisos…
        </p>
      )}
      {avisos?.length === 0 && <p className="text-xl">{resueltos ? 'No se resolvió ningún aviso en los últimos 30 días.' : 'No hay nada pendiente.'}</p>}
      <div className="flex flex-col gap-7">
        {ORDEN.map((tipo) => {
          const lista = avisos?.filter((a) => a.tipo === tipo) ?? []
          if (lista.length === 0) return null
          return (
            <section key={tipo} aria-label={TITULOS[tipo]}>
              <h2 className="mb-2 text-2xl font-bold">
                {TITULOS[tipo]} <span className="font-normal text-neutral-600 dark:text-neutral-400">({lista.length})</span>
              </h2>
              <ul className="flex flex-col gap-3">
                {lista.map((a) => (
                  <li key={a.id} className={`${tarjeta} ${a.urgente && !resueltos ? 'border-red-700 dark:border-red-500' : ''}`}>
                    <p className="text-lg">
                      {a.urgente && <strong className="mr-2 rounded-full bg-red-700 px-3 py-0.5 text-base text-white">Urgente</strong>}
                      {a.mensaje}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                      {a.tipo === 'pedido_extra' && !resueltos ? (
                        <Link to="/pedidos" className={`${botonPrincipal} inline-flex items-center`}>
                          Responder
                        </Link>
                      ) : (
                        a.tipo !== 'pedido_extra' && (
                          <button type="button" disabled={ocupado === a.id} onClick={() => void marcar(a)} className={boton}>
                            {resueltos ? 'Volver a pendientes' : 'Marcar como resuelto'}
                          </button>
                        )
                      )}
                      {a.tipo === 'sin_trabajar' && !resueltos && a.territorio_id != null && a.plazo_aviso_dias != null && (
                        <PlazoTerritorio territorioId={a.territorio_id} dias={a.plazo_aviso_dias} onCambio={() => void traer().catch(() => {})} />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </>
  )
}
