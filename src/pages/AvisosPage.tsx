import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { avisarCambio, cargarAvisos, resolverAviso, revisarAvisos, type Aviso } from '../avisos/avisos'
import { PlazoTerritorio } from '../avisos/PlazoTerritorio'
import type { NombreIcono } from '../Iconos'
import { Lista, Mensaje, Renglon, type Color } from '../Piezas'
import { clasePestana, grupoPestanas } from '../salidas/estilos'
import { textoDeError } from '../salidas/salidas'

const chico = 'inline-flex min-h-11 items-center rounded-[14px] bg-relieve px-4 text-base font-semibold text-enlace hover:bg-(--relieve-fuerte) disabled:opacity-40'

/** De lo que hay que responder hoy a lo que puede esperar. */
const TIPOS: { tipo: Aviso['tipo']; titulo: string; icono: NombreIcono; color: Color }[] = [
  { tipo: 'pedido_extra', titulo: 'Pedidos de territorio extra', icono: 'pedidos', color: 'azul' },
  { tipo: 'cambio_lugar', titulo: 'Cambios de lugar de encuentro', icono: 'lugar', color: 'naranja' },
  { tipo: 'personal_vencido', titulo: 'Territorios personales', icono: 'cuenta', color: 'rojo' },
  { tipo: 'sin_trabajar', titulo: 'Territorios sin trabajar', icono: 'reloj', color: 'violeta' },
]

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
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="Qué ver" className={grupoPestanas}>
        <button type="button" role="tab" aria-selected={!resueltos} onClick={() => ver(false)} className={clasePestana(!resueltos)}>
          Pendientes
        </button>
        <button type="button" role="tab" aria-selected={resueltos} onClick={() => ver(true)} className={clasePestana(resueltos)}>
          Resueltos
        </button>
      </div>
      {error && (
        <Mensaje ok={false} className="">
          {error}
        </Mensaje>
      )}
      {!avisos && !error && (
        <p role="status" className="px-1 text-lg">
          Cargando avisos…
        </p>
      )}
      {avisos?.length === 0 && <p className="px-1 text-lg text-suave">{resueltos ? 'No se resolvió ningún aviso en los últimos 30 días.' : 'No hay nada pendiente.'}</p>}
      {TIPOS.map(({ tipo, titulo, icono, color }) => {
        const lista = avisos?.filter((a) => a.tipo === tipo) ?? []
        if (lista.length === 0) return null
        return (
          <section key={tipo} aria-label={titulo}>
            <h2 className="mb-2 px-1 titulo-parte">
              {titulo} <span className="font-medium text-suave">{lista.length}</span>
            </h2>
            <Lista>
              {lista.map((a) => (
                <Renglon
                  key={a.id}
                  icono={icono}
                  color={color}
                  titulo={
                    <>
                      {a.urgente && <strong className="mr-1.5 text-peligro">Urgente.</strong>}
                      <span>{a.mensaje}</span>
                    </>
                  }
                >
                  <div className="flex flex-wrap items-center gap-2 pr-4 pb-3 pl-[67px]">
                    {a.tipo === 'pedido_extra' && !resueltos ? (
                      <Link to="/pedidos" className={chico}>
                        Responder
                      </Link>
                    ) : (
                      a.tipo !== 'pedido_extra' && (
                        <button
                          type="button"
                          disabled={ocupado === a.id}
                          onClick={() => void marcar(a)}
                          className={chico}
                        >
                          {resueltos ? 'Volver a pendientes' : 'Marcar como resuelto'}
                        </button>
                      )
                    )}
                    {a.tipo === 'sin_trabajar' && !resueltos && a.territorio_id != null && a.plazo_aviso_dias != null && (
                      <PlazoTerritorio territorioId={a.territorio_id} dias={a.plazo_aviso_dias} onCambio={() => void traer().catch(() => {})} />
                    )}
                  </div>
                </Renglon>
              ))}
            </Lista>
          </section>
        )
      })}
    </div>
  )
}
