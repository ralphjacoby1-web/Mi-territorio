import { useState } from 'react'
import type { TerritorioEnSalida } from '../avance/useAvance'
import { calleCorta } from '../calles/calles'
import type { RedCalles } from '../calles/manzanas'
import { boton, botonActivo, tarjeta } from '../salidas/estilos'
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
    <section aria-label="Recorrido" className={tarjeta}>
      <h2 className="mb-2 font-titulo text-2xl leading-tight font-medium tracking-tight">Recorrido a pie</h2>
      {varios && !elegido && <p className="mb-2 text-lg text-suave">¿De qué territorio?</p>}
      <div className="flex flex-wrap gap-2">
        {conTodo.map((t) => (
          <button
            key={t.territorio.id}
            type="button"
            aria-pressed={t === actual}
            aria-label={varios ? `Recorrido del ${t.territorio.numero}` : undefined}
            onClick={() => armar(t, encuentro)}
            className={t === actual ? botonActivo : boton}
          >
            {varios ? t.territorio.numero : 'Ver recorrido'}
          </button>
        ))}
      </div>
      {aviso && (
        <p role="status" className="mt-2 text-lg">
          {aviso}
        </p>
      )}
      {actual && elegido && (
        <>
          <p className="mt-3 text-lg">
            <strong>
              {textoDistancia(elegido.recorrido.metros)}, unos {minutosDe(elegido.recorrido.metros)} minutos caminando
            </strong>{' '}
            (sin contar las visitas). Seguí los números del mapa.
            {actual.faltaron && [...actual.faltaron.cuadras].some((c) => !actual.hechas.has(c)) && ' Primero va por las cuadras que faltaron la vez anterior.'}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {yo && (
              <button type="button" onClick={() => armar(actual, yo)} className={boton}>
                Desde donde estoy
              </button>
            )}
            <button type="button" onClick={() => onElegir(null)} className={boton}>
              Sacar del mapa
            </button>
          </div>
          <details className="mt-3 rounded-2xl border border-control px-4 py-3">
            <summary className="cursor-pointer text-lg font-semibold">Paso a paso</summary>
            <ol aria-label="Paso a paso" className="mt-2 list-decimal pl-7 text-lg">
              {elegido.recorrido.pasos.map((p, i) => (
                <li key={i} className="py-1">
                  {p.calle ? calleCorta(p.calle) : 'Calle sin nombre'}, {textoDistancia(Math.max(10, p.metros))}
                  {p.dePaso && <span className="text-suave"> (solo de paso)</span>}
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
    </section>
  )
}
