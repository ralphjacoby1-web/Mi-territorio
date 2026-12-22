import { useState } from 'react'
import type { TerritorioEnSalida } from '../avance/useAvance'
import { calleCorta } from '../calles/calles'
import type { RedCalles } from '../calles/manzanas'
import { Desplegable, Lista, Renglon, RenglonAccion } from '../Piezas'
import type { Lugar } from '../salidas/salidas'
import { textoDistancia, type Posicion } from '../salidas/ubicacion'
import { armarRecorrido, minutosDe, type Recorrido } from './recorrido'

export type RecorridoElegido = { territorioId: number; recorrido: Recorrido }

/** El recorrido a pie sugerido de un territorio: se arma con lo que falta y queda fijo hasta que se vuelve a pedir. */
export function PanelRecorrido({
  territorios,
  red,
  lugar,
  yo,
  elegido,
  onElegir,
}: {
  territorios: TerritorioEnSalida[]
  red: RedCalles | null
  lugar: Lugar | null
  yo: Posicion | null
  elegido: RecorridoElegido | null
  onElegir: (r: RecorridoElegido | null) => void
}) {
  const [aviso, setAviso] = useState('')
  const conTodo = territorios.filter((t) => t.manzanas.length > 0)
  if (!red || conTodo.length === 0) return null

  function armar(t: TerritorioEnSalida, desde: { lat: number; lng: number } | null) {
    const recorrido = armarRecorrido(t.manzanas, red!, { hechas: t.hechas, primero: t.faltaron?.cuadras, desde })
    setAviso(recorrido ? '' : `No queda nada para recorrer en el ${t.territorio.numero}.`)
    onElegir(recorrido && { territorioId: t.territorio.id, recorrido })
  }

  const encuentro = lugar?.lat != null && lugar.lng != null ? { lat: lugar.lat, lng: lugar.lng } : null
  const actual = conTodo.find((t) => t.territorio.id === elegido?.territorioId)
  const varios = conTodo.length > 1

  return (
    <section aria-label="Recorrido">
      <h2 className="mb-2 px-1 titulo-parte">Recorrido a pie</h2>
      <Lista>
        {conTodo.map((t) => (
          <Renglon
            key={t.territorio.id}
            icono="ruta"
            color="violeta"
            titulo={varios ? `Territorio ${t.territorio.numero}` : 'Ver recorrido'}
            detalle={t === actual && elegido ? `${textoDistancia(elegido.recorrido.metros)}, unos ${minutosDe(elegido.recorrido.metros)} minutos caminando` : 'Por las manzanas que faltan'}
            aria-label={varios ? `Recorrido del ${t.territorio.numero}` : undefined}
            onClick={() => armar(t, encuentro)}
          />
        ))}
        {actual && yo && (
          <RenglonAccion icono="flecha" onClick={() => armar(actual, yo)}>
            Desde donde estoy
          </RenglonAccion>
        )}
        {actual && (
          <RenglonAccion icono="cruz" onClick={() => onElegir(null)}>
            Sacar del mapa
          </RenglonAccion>
        )}
      </Lista>
      {aviso && (
        <p role="status" className="mt-2 px-1 text-base">
          {aviso}
        </p>
      )}
      {actual && elegido && (
        <>
          <p className="my-2.5 px-1 text-base text-suave">
            Seguí los números del mapa. El tiempo es sin contar las visitas.
            {actual.faltaron && [...actual.faltaron.cuadras].some((c) => !actual.hechas.has(c)) && ' Primero va por las cuadras que faltaron la vez anterior.'}
          </p>
          <Desplegable titulo="Paso a paso">
            <ol aria-label="Paso a paso" className="list-decimal pl-7 text-base">
              {elegido.recorrido.pasos.map((p, i) => (
                <li key={i} className="py-1">
                  {p.calle ? calleCorta(p.calle) : 'Calle sin nombre'}, {textoDistancia(Math.max(10, p.metros))}
                  {p.dePaso && <span className="text-suave"> (solo de paso)</span>}
                </li>
              ))}
            </ol>
          </Desplegable>
        </>
      )}
    </section>
  )
}
