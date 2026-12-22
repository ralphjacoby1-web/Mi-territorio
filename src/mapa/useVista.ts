import { useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sumarDias } from '../planilla/planilla'
import type { Registro } from '../reportes/reportes'
import { hoyLocal } from '../salidas/salidas'
import type { Territorio } from './territorios'
import { cargarRegistros, cargarSemanas, cuantosEsperan, semanasConDatos, ultimasAl, type DosSemanas, type Vista } from './vistas'

const NADIE: ReadonlySet<number> = new Set()

/** La vista elegida del mapa y lo que necesita: las salidas de la semana o el historial, que se piden recién al elegirla. */
export function useVista(client: SupabaseClient, territorios: Territorio[], personales: ReadonlyMap<number, unknown>, alFrente: boolean) {
  const hoy = hoyLocal()
  const [vista, setVista] = useState<Vista>('normal')
  const [semanas, setSemanas] = useState<DosSemanas | null>(null)
  const [cual, setCual] = useState<0 | 1>(0)
  const [registros, setRegistros] = useState<Registro[] | null>(null)
  const [atras, setAtras] = useState(0)
  const [error, setError] = useState(false)

  // Se vuelve a pedir al cerrar una ventana: ahí se pudo armar la semana o cerrar una salida.
  useEffect(() => {
    if (!alFrente || (vista !== 'semana' && vista !== 'calor')) return
    let vigente = true
    const falla = () => vigente && setError(true)
    const llega = () => vigente && setError(false)
    if (vista === 'semana') cargarSemanas(client, hoy).then((s) => (llega(), vigente && setSemanas(s)), falla)
    else cargarRegistros(client, hoy).then((r) => (llega(), vigente && setRegistros(r)), falla)
    return () => {
      vigente = false
    }
  }, [client, vista, alFrente, hoy])

  const fecha = vista === 'calor' ? sumarDias(hoy, -7 * atras) : hoy
  const ultimas = useMemo(() => (vista === 'calor' && registros ? ultimasAl(registros, territorios, fecha) : null), [vista, registros, territorios, fecha])
  const enSemana = (vista === 'semana' && semanas?.[cual].territorios) || NADIE

  return {
    vista,
    /** Al cambiar de vista, el calor vuelve a hoy. */
    elegir: (v: Vista) => {
      setVista(v)
      setAtras(0)
      setError(false)
    },
    fecha,
    enSemana,
    ultimas,
    error,
    semana: { cual, setCual, lunes: semanas?.[cual].lunes, cuantos: semanas ? enSemana.size : null },
    calor: {
      atras,
      setAtras,
      maximo: registros ? semanasConDatos(registros, hoy) : 0,
      cuenta: ultimas && cuantosEsperan(ultimas, territorios, personales, fecha),
    },
  }
}
export type DatosVista = ReturnType<typeof useVista>
