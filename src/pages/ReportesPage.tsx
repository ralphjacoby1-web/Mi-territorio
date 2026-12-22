import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { lunesDe } from '../planilla/planilla'
import { ElAnio } from '../reportes/ElAnio'
import { Historial } from '../reportes/Historial'
import { Planillas } from '../reportes/Planillas'
import { cargarBase, cargarSalidasDelAnio, registrosDe, type Base } from '../reportes/reportes'
import { clasePestana, grupoPestanas } from '../salidas/estilos'
import { hoyLocal, type Salida } from '../salidas/salidas'

const PARTES = { anio: 'El año', historial: 'Historial', planillas: 'Planillas' }
type Parte = keyof typeof PARTES

/** Pantalla del encargado: el año en doce mapas, el historial en una tabla y todas las planillas. */
export function ReportesPage() {
  const { client } = useAuth()
  const [parametros, setParametros] = useSearchParams()
  const [hoy] = useState(hoyLocal)
  const [base, setBase] = useState<Base | null>(null)
  const [datos, setDatos] = useState<{ anio: number; salidas: Salida[] } | null>(null)
  const [error, setError] = useState(false)

  const ver = parametros.get('ver')
  const parte: Parte = ver === 'historial' || ver === 'planillas' ? ver : 'anio'
  const pedida = parametros.get('semana')
  const semana = pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) && !Number.isNaN(Date.parse(pedida)) ? lunesDe(pedida) : null
  const anioActual = Number(hoy.slice(0, 4))
  const anio = Number(parametros.get('anio')?.match(/^\d{4}$/)?.[0] ?? semana?.slice(0, 4) ?? anioActual)
  const mes = Number(parametros.get('mes')?.match(/^([1-9]|1[0-2])$/)?.[0]) || null
  const territorio = Number(parametros.get('territorio')?.match(/^\d{1,6}$/)?.[0]) || null

  /** Lo que se está mirando queda en la dirección; null lo saca. */
  function cambiar(cambios: Record<string, string | number | null>) {
    setParametros(
      (p) => {
        const nuevos = new URLSearchParams(p)
        for (const [clave, valor] of Object.entries(cambios)) {
          if (valor == null) nuevos.delete(clave)
          else nuevos.set(clave, String(valor))
        }
        return nuevos
      },
      { replace: true },
    )
  }

  useEffect(() => {
    let vigente = true
    cargarBase(client, hoy)
      .then((b) => vigente && setBase(b))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [client, hoy])

  useEffect(() => {
    let vigente = true
    cargarSalidasDelAnio(client, anio)
      .then((salidas) => vigente && setDatos({ anio, salidas }))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [client, anio])

  // Al pasar de una parte a otra se empieza desde arriba.
  const arriba = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const ventana = arriba.current?.closest('.ventana-contenido')
    if (ventana) ventana.scrollTop = 0
  }, [parte])

  const territorios = base?.territorios
  const registros = useMemo(() => (datos && territorios ? registrosDe(datos.salidas, territorios, hoy) : []), [datos, territorios, hoy])

  if (error)
    return (
      <p role="alert" className="text-xl text-peligro">
        No se pudieron cargar los reportes. Revisá la conexión y volvé a entrar.
      </p>
    )
  if (!base)
    return (
      <p role="status" className="text-xl">
        Cargando los reportes…
      </p>
    )

  // Una semana armada por adelantado puede ser del año que viene.
  const ultimo = Math.max(anioActual, anio, ...base.semanas.map((s) => Number(s.lunes.slice(0, 4))))
  const primero = Math.min(base.primerAnio, anio)
  const anios = Array.from({ length: ultimo - primero + 1 }, (_, i) => ultimo - i)

  return (
    <>
      <div ref={arriba} className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <div role="tablist" aria-label="Qué ver" className={`${grupoPestanas} grow compu:max-w-md`}>
          {(Object.keys(PARTES) as Parte[]).map((p) => (
            <button key={p} type="button" role="tab" aria-selected={parte === p} onClick={() => cambiar({ ver: p, mes: null, territorio: null })} className={clasePestana(parte === p)}>
              {PARTES[p]}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-base font-semibold">
          Año
          <select value={anio} onChange={(e) => cambiar({ anio: e.target.value, mes: null })} className="min-h-11 rounded-[14px] bg-relieve px-3 text-lg font-semibold">
            {anios.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
      </div>
      {datos?.anio !== anio ? (
        <p role="status" className="text-xl">
          Cargando {anio}…
        </p>
      ) : parte === 'anio' ? (
        <ElAnio
          anio={anio}
          hoy={hoy}
          base={base}
          registros={registros}
          onMes={(m) => cambiar({ ver: 'historial', mes: m })}
          onTerritorio={(t) => cambiar({ ver: 'historial', territorio: t })}
        />
      ) : parte === 'historial' ? (
        <Historial
          anio={anio}
          base={base}
          registros={registros}
          mes={mes}
          territorio={territorio}
          onMes={(m) => cambiar({ mes: m })}
          onTerritorio={(t) => cambiar({ territorio: t })}
          onQuitar={() => cambiar({ mes: null, territorio: null })}
        />
      ) : (
        <Planillas
          anio={anio}
          hoy={hoy}
          semanas={base.semanas}
          grupos={base.grupos}
          salidas={datos.salidas}
          abierta={semana}
          onAbrir={(lunes) => cambiar({ semana: lunes, anio })}
        />
      )}
    </>
  )
}
