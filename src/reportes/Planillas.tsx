import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { Dialogo } from '../Dialogo'
import { lunesDe, primerLunes, rangoSemana, sumarDias } from '../planilla/planilla'
import { VistaPlanilla } from '../planilla/VistaPlanilla'
import { boton, tarjeta } from '../salidas/estilos'
import { cargarSalidas, llevaTerritorios, type Grupo, type Salida } from '../salidas/salidas'
import { MESES, planillasPorMes, type SemanaArmada } from './reportes'

/** Todas las planillas del año, ordenadas por mes. Se miran y se bajan; se cambian desde Planilla. */
export function Planillas({
  anio,
  hoy,
  semanas,
  grupos,
  salidas,
  abierta,
  onAbrir,
}: {
  anio: number
  hoy: string
  semanas: SemanaArmada[]
  grupos: Grupo[]
  salidas: Salida[]
  /** El lunes de la planilla que se está mirando. */
  abierta: string | null
  onAbrir: (lunes: string | null) => void
}) {
  const meses = planillasPorMes(semanas, anio)
  const esta = lunesDe(hoy)
  return (
    <>
      {meses.length === 0 && <p className="text-xl">No hay planillas en {anio}.</p>}
      <div className="flex flex-col gap-6">
        {meses.map(({ mes, semanas: lista }) => (
          <section key={mes} aria-label={`${MESES[mes - 1]} de ${anio}`}>
            <h2 className="mb-2 font-titulo text-2xl leading-tight font-medium tracking-tight">
              {MESES[mes - 1]} <span className="font-normal text-suave">· {lista.length === 1 ? '1 planilla' : `${lista.length} planillas`}</span>
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {lista.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => onAbrir(s.lunes)} className={`${tarjeta} block h-full w-full text-left hover:bg-relieve`}>
                    <span className="block text-lg leading-tight font-semibold">{rangoSemana(s.lunes)}</span>
                    <span className="mt-1 block text-base text-suave">{resumen(salidas, s, esta)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {abierta && <PlanillaGuardada key={abierta} lunes={abierta} hoy={hoy} armada={semanas.some((s) => s.lunes === abierta)} grupos={grupos} onCerrar={() => onAbrir(null)} />}
    </>
  )
}

function resumen(salidas: Salida[], semana: SemanaArmada, esta: string): string {
  const suyas = salidas.filter((s) => s.semana_id === semana.id)
  const partes = [suyas.length === 1 ? '1 salida' : `${suyas.length} salidas`]
  if (semana.lunes === esta) partes.unshift('Esta semana')
  else if (semana.lunes > esta) partes.unshift('Próxima')
  else {
    const faltan = suyas.filter((s) => !s.cerrada && llevaTerritorios(s)).length
    if (faltan > 0) partes.push(`${faltan} sin cerrar`)
  }
  return partes.join(' · ')
}

function PlanillaGuardada({ lunes, hoy, armada, grupos, onCerrar }: { lunes: string; hoy: string; armada: boolean; grupos: Grupo[]; onCerrar: () => void }) {
  const { client } = useAuth()
  const [salidas, setSalidas] = useState<Salida[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!armada) return
    let vigente = true
    cargarSalidas(client, { desde: lunes, hasta: sumarDias(lunes, 6) })
      .then((s) => vigente && setSalidas(s))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [client, lunes, armada])

  return (
    <Dialogo titulo={`Semana del ${rangoSemana(lunes)}`} ancho="grande" onCerrar={onCerrar}>
      {!armada ? (
        <p className="text-lg">Esa semana no tiene planilla.</p>
      ) : error ? (
        <p role="alert" className="text-lg text-red-700 dark:text-red-400">
          No se pudo cargar la planilla. Revisá la conexión y probá de nuevo.
        </p>
      ) : !salidas ? (
        <p role="status" className="text-lg">
          Cargando la planilla…
        </p>
      ) : (
        <>
          <VistaPlanilla lunes={lunes} salidas={salidas} grupos={grupos} />
          {lunes >= primerLunes(hoy) && (
            <Link to={`/planilla?semana=${lunes}`} className={`${boton} mt-4 inline-flex items-center`}>
              Abrir en Planilla
            </Link>
          )}
        </>
      )}
    </Dialogo>
  )
}
