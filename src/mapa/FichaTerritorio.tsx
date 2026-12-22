import { useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { PlazoTerritorio } from '../avisos/PlazoTerritorio'
import { Dialogo } from '../Dialogo'
import { HistorialTerritorio } from '../historial/HistorialTerritorio'
import type { Trabajo } from '../historial/historial'
import { useHistorial } from '../historial/useHistorial'
import { boton, botonPrincipal } from '../salidas/estilos'
import { devolverPersonal, hoyLocal, textoDeError, type TerritorioPersonal } from '../salidas/salidas'
import { contorno } from './contorno'
import { COLOR_SIN_TIPO, diasDesde, type Territorio } from './territorios'

/** Ficha que aparece al tocar un territorio: su forma, la última vez que se trabajó, el año y el historial. */
export function FichaTerritorio({
  territorio,
  personal,
  onCerrar,
  onPlazo,
  onEditar,
  onDevuelto,
}: {
  territorio: Territorio
  /** Quién lo tiene, si es un territorio personal. */
  personal?: TerritorioPersonal
  onCerrar: () => void
  /** El encargado cambió después de cuántos días avisa. */
  onPlazo: (dias: number) => void
  onEditar: () => void
  /** El encargado anotó que lo devolvieron. */
  onDevuelto: () => Promise<void> | void
}) {
  const auth = useAuth()
  const esEncargado = auth.estado === 'con-sesion' && auth.perfil.rol === 'encargado'
  const plazo = territorio.plazo_aviso_dias ?? 120
  const dias = territorio.ultima_vez ? diasDesde(territorio.ultima_vez) : null
  const { historial, error } = useHistorial(territorio.id)
  const [devolviendo, setDevolviendo] = useState(false)

  return (
    <section
      aria-label={`Ficha del territorio ${territorio.numero}`}
      className="ficha vidrio sobre-vidrio absolute inset-x-2 bottom-[calc(var(--menu-abajo)+8px)] z-[500] flex max-h-[52%] flex-col overflow-hidden rounded-[2.5rem] compu:inset-x-auto compu:top-4 compu:right-4 compu:bottom-auto compu:max-h-[calc(100%-32px)] compu:w-[372px]"
    >
      <div className="flex min-h-0 flex-col gap-2.5 overflow-y-auto overscroll-contain p-3">
        <header className={`contraste relative h-28 shrink-0 overflow-hidden rounded-[1.875rem] compu:h-60 ${personal ? 'de-alguien' : ''}`}>
          <svg
            viewBox="-2 -2 104 104"
            aria-hidden="true"
            className="absolute top-2 right-20 h-24 w-24 overflow-visible compu:top-12 compu:right-auto compu:left-1/2 compu:h-40 compu:w-40 compu:-translate-x-1/3"
          >
            <path d={contorno(territorio.limite)} fill="#fff" fillOpacity="0.15" stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </svg>
          <h2 className="absolute top-2.5 left-5 text-6xl leading-none font-medium tracking-[-0.05em] tabular-nums compu:text-[5.5rem]">
            <span className="sr-only">Territorio </span>
            {territorio.numero}
          </h2>
          <p className="absolute bottom-3.5 left-5 flex max-w-[60%] items-center gap-2 truncate text-base">
            <span aria-hidden="true" className="size-3 shrink-0 rounded-full ring-1 ring-white/50" style={{ background: territorio.tipo_color ?? COLOR_SIN_TIPO }} />
            {territorio.tipo ?? 'Sin tipo'}
            {territorio.nombre && ` · ${territorio.nombre}`}
          </p>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar la ficha"
            className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-relieve outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-white"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </header>

        <div className="shrink-0 rounded-[1.875rem] bg-tarjeta p-5">
          {personal ? (
            <>
              <p className={titulo}>Lo tiene {personal.publicador}</p>
              <p className="mt-2 text-base leading-snug text-suave">
                Es su territorio personal desde el {fechaLarga(personal.fecha_entrega)}. Hasta que lo devuelva no se puede usar en las salidas.
              </p>
            </>
          ) : (
            <>
              <p className={titulo}>{haceCuanto(dias)}</p>
              {territorio.ultima_vez && <p className="mt-1.5 text-base text-suave">La última vez fue el {fechaLarga(territorio.ultima_vez)}.</p>}
              {dias != null && dias > plazo && (
                <p className="mt-1.5 flex items-center gap-2 text-base">
                  <span aria-hidden="true" className="size-3 shrink-0 rounded-full bg-(--calor-3)" />
                  Pasó el plazo de {plazoEnTexto(plazo)}.
                </p>
              )}
              {historial && <EsteAnio trabajos={historial.trabajos} />}
            </>
          )}
        </div>

        {esEncargado && (
          <div className="flex shrink-0 gap-2">
            {personal && (
              <button type="button" onClick={() => setDevolviendo(true)} className={`${botonPrincipal} min-h-14 flex-1`}>
                Marcar como devuelto
              </button>
            )}
            <button type="button" onClick={onEditar} aria-label={`Editar el territorio ${territorio.numero}`} className={`${boton} min-h-14 border-transparent ${personal ? '' : 'flex-1'}`}>
              Editar
            </button>
          </div>
        )}

        <div className="shrink-0 rounded-[1.875rem] bg-tarjeta p-5">
          <HistorialTerritorio historial={historial} error={error} />
          {esEncargado && !personal && territorio.id > 0 && (
            <div className="mt-4 border-t border-borde pt-3">
              <PlazoTerritorio territorioId={territorio.id} dias={plazo} onCambio={onPlazo} />
            </div>
          )}
        </div>
      </div>
      {devolviendo && personal && <Devolver personal={personal} onCerrar={() => setDevolviendo(false)} onDevuelto={onDevuelto} />}
    </section>
  )
}

const titulo = 'font-titulo text-2xl leading-[1.12] font-medium tracking-tight text-balance'

/** Los doce meses de este año, con los que se trabajó pintados. */
function EsteAnio({ trabajos }: { trabajos: Trabajo[] }) {
  const hoy = hoyLocal()
  const anio = hoy.slice(0, 4)
  const veces = trabajos.filter((t) => t.fecha.startsWith(anio))
  const meses = new Set(veces.map((t) => Number(t.fecha.slice(5, 7)) - 1))
  return (
    <div className="mt-5">
      <p className="mb-2.5 flex justify-between gap-3 text-base">
        <span className="font-medium">Este año</span>
        <span className="text-suave">{veces.length === 0 ? 'Todavía no se trabajó' : veces.length === 1 ? 'Se trabajó 1 vez' : `Se trabajó ${veces.length} veces`}</span>
      </p>
      <ol aria-label="Meses en que se trabajó este año" className="grid grid-cols-12 gap-1">
        {Array.from('EFMAMJJASOND').map((letra, i) => {
          const futuro = i > Number(hoy.slice(5, 7)) - 1
          return (
            <li key={i} className="text-center text-sm text-suave">
              <span
                aria-hidden="true"
                className={`mb-1 block h-8 rounded-lg compu:h-11 ${meses.has(i) ? 'pildora' : futuro ? 'border border-borde' : 'bg-relieve'}`}
              />
              <span aria-hidden="true">{letra}</span>
              {meses.has(i) && <span className="sr-only">{new Date(2026, i, 1).toLocaleDateString('es-AR', { month: 'long' })}</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Devolver({ personal, onCerrar, onDevuelto }: { personal: TerritorioPersonal; onCerrar: () => void; onDevuelto: () => Promise<void> | void }) {
  const { client } = useAuth()
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  async function devolver() {
    setOcupado(true)
    setError('')
    try {
      await devolverPersonal(client, personal.numero, hoyLocal())
      await onDevuelto()
      onCerrar()
    } catch (err) {
      setError(textoDeError(err))
      setOcupado(false)
    }
  }

  return (
    <Dialogo titulo={`¿${personal.publicador} devolvió el ${personal.numero}?`} confirmar ancho="chico" onCerrar={onCerrar}>
      <p className="mb-5 text-lg">Queda libre desde hoy y se puede volver a usar en las salidas. En el historial queda quién lo tuvo.</p>
      {error && (
        <p role="alert" className="mb-3 text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={ocupado} onClick={() => void devolver()} className={botonPrincipal}>
          Sí, lo devolvió hoy
        </button>
        <button type="button" disabled={ocupado} onClick={onCerrar} className={boton}>
          No
        </button>
      </div>
    </Dialogo>
  )
}

function fechaLarga(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
}

function haceCuanto(dias: number | null) {
  if (dias == null) return 'Todavía no hay salidas registradas'
  if (dias <= 0) return 'Se trabajó hoy'
  if (dias === 1) return 'Se trabajó ayer'
  if (dias < 60) return `Hace ${dias} días que no se trabaja`
  return `Hace ${Math.floor(dias / 30)} meses que no se trabaja`
}

function plazoEnTexto(dias: number) {
  return dias % 30 === 0 ? `${dias / 30} ${dias === 30 ? 'mes' : 'meses'}` : `${dias} días`
}
