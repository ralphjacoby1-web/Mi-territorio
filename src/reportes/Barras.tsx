import { useState } from 'react'
import { MESES } from './reportes'

const PRIMEROS = 6

/** Columnas de enero a diciembre. Tocar una elige ese mes; tocarla de nuevo lo saca. */
export function BarrasMeses({ cantidades, elegido, onElegir }: { cantidades: number[]; elegido: number | null; onElegir: (mes: number | null) => void }) {
  const maximo = Math.max(1, ...cantidades)
  return (
    <div role="group" aria-label="Por mes" className="flex h-44 gap-0.5">
      {cantidades.map((n, i) => {
        const activo = elegido === i + 1
        return (
          <button
            key={MESES[i]}
            type="button"
            aria-pressed={activo}
            aria-label={`${MESES[i]}: ${n}`}
            title={`${MESES[i]}: ${n}`}
            disabled={n === 0 && !activo}
            onClick={() => onElegir(activo ? null : i + 1)}
            className="flex min-w-0 flex-1 flex-col items-center justify-end rounded-lg text-sm enabled:hover:bg-relieve"
          >
            {n > 0 && <span className="tabular-nums">{n}</span>}
            <span
              className={`w-full max-w-7 rounded-t-md bg-(--azul) ${elegido != null && !activo ? 'opacity-35' : ''}`}
              style={{ height: n === 0 ? 1 : `${Math.max(3, (n / maximo) * 72)}%` }}
            />
            <span className={`pt-1 ${activo ? 'font-bold' : 'text-suave'}`}>{MESES[i].slice(0, 1)}</span>
          </button>
        )
      })}
    </div>
  )
}

/** Una barra por nombre, de mayor a menor. Tocar una filtra por ese nombre; tocarla de nuevo lo saca. */
export function BarrasNombres({
  titulo,
  datos,
  elegido,
  onElegir,
}: {
  titulo: string
  datos: { nombre: string; cantidad: number }[]
  elegido: string
  onElegir: (nombre: string) => void
}) {
  const [todos, setTodos] = useState(false)
  const maximo = Math.max(1, ...datos.map((d) => d.cantidad))
  // El elegido queda siempre a la vista, aunque no esté entre los primeros.
  const visibles = todos ? datos : datos.filter((d, i) => i < PRIMEROS || d.nombre === elegido)
  return (
    <>
      <div role="group" aria-label={titulo}>
        {visibles.map(({ nombre, cantidad }) => {
          const activo = nombre === elegido
          return (
            <button
              key={nombre}
              type="button"
              aria-pressed={activo}
              aria-label={`${nombre}: ${cantidad}`}
              title={`${nombre}: ${cantidad}`}
              onClick={() => onElegir(activo ? '' : nombre)}
              className="block min-h-11 w-full rounded-lg py-1 text-left text-base hover:bg-relieve"
            >
              <span className="flex justify-between gap-2">
                <span className={`truncate ${activo ? 'font-bold' : ''}`}>{nombre}</span>
                <span className="tabular-nums">{cantidad}</span>
              </span>
              <span
                className={`block h-2 min-w-1 rounded-full bg-(--azul) ${elegido && !activo ? 'opacity-35' : ''}`}
                style={{ width: `${(cantidad / maximo) * 100}%` }}
              />
            </button>
          )
        })}
      </div>
      {datos.length > PRIMEROS && (
        <button type="button" onClick={() => setTodos(!todos)} className="min-h-11 text-base font-semibold text-enlace">
          {todos ? 'Ver menos' : `Ver los ${datos.length}`}
        </button>
      )}
    </>
  )
}
