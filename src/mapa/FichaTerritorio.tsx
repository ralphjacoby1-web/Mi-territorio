import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { PlazoTerritorio } from '../avisos/PlazoTerritorio'
import { calleCorta, callesDeTerritorio, cargarCalles, type Calles } from '../calles/calles'
import { HistorialTerritorio } from '../historial/HistorialTerritorio'
import { COLOR_SIN_TIPO, diasDesde, type Territorio } from './territorios'

/** Ficha que aparece al tocar un territorio: número, tipo y la última vez que se trabajó. */
export function FichaTerritorio({
  territorio,
  onCerrar,
  onPlazo,
}: {
  territorio: Territorio
  onCerrar: () => void
  /** El encargado cambió después de cuántos días avisa. */
  onPlazo: (dias: number) => void
}) {
  const auth = useAuth()
  const plazo = territorio.plazo_aviso_dias ?? 120
  const dias = territorio.ultima_vez ? diasDesde(territorio.ultima_vez) : null
  const haceMucho = dias == null || dias > plazo
  const [mapaCalles, setMapaCalles] = useState<Calles | null>(null)
  useEffect(() => {
    let vigente = true
    // Si no se pueden cargar, la ficha sale sin las calles.
    cargarCalles().then(
      (c) => vigente && setMapaCalles(c),
      () => {},
    )
    return () => {
      vigente = false
    }
  }, [])
  const calles = useMemo(() => (mapaCalles ? callesDeTerritorio(territorio.limite, mapaCalles) : null), [mapaCalles, territorio.limite])

  return (
    <section
      aria-label={`Ficha del territorio ${territorio.numero}`}
      className="ficha absolute inset-x-2 bottom-[calc(var(--menu-abajo)+8px)] z-[500] flex max-h-[44%] flex-col overflow-hidden rounded-[2rem] border border-(--vidrio-borde) bg-(--ventana) shadow-2xl backdrop-blur-2xl compu:inset-x-auto compu:top-3 compu:right-3 compu:bottom-auto compu:max-h-[calc(100%-120px)] compu:w-[380px]"
    >
      <div className="flex shrink-0 items-start justify-between gap-2 pt-4 pr-3 pb-2 pl-6">
        <div className="min-w-0">
          <h2 className="text-2xl leading-tight font-normal tracking-tight">Territorio {territorio.numero}</h2>
          {territorio.nombre && <p className="truncate text-lg">{territorio.nombre}</p>}
        </div>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar la ficha"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-tarjeta hover:bg-relieve"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-3">
        <div className="rounded-3xl bg-tarjeta p-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-lg">
            <dt className="text-suave">Tipo</dt>
            <dd className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block size-3.5 shrink-0 rounded-full"
                style={{ background: territorio.tipo_color ?? COLOR_SIN_TIPO }}
              />
              {territorio.tipo ?? 'Sin tipo'}
            </dd>
            <dt className="text-suave">Última vez</dt>
            <dd>{territorio.ultima_vez ? `${fechaLarga(territorio.ultima_vez)} (${haceCuanto(dias!)})` : 'Todavía no hay salidas registradas'}</dd>
            {calles && calles.borde.length > 0 && (
              <>
                <dt className="text-suave">Entre</dt>
                <dd>{calles.borde.map(calleCorta).join(', ')}</dd>
              </>
            )}
            {calles && calles.dentro.length > 0 && (
              <>
                <dt className="text-suave">Adentro</dt>
                <dd>{calles.dentro.map(calleCorta).join(', ')}</dd>
              </>
            )}
          </dl>
          {territorio.ultima_vez && haceMucho && (
            <p className="mt-2 rounded-xl bg-amber-100 px-3 py-2 text-base text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              Hace más de {plazoEnTexto(plazo)} que no se trabaja.
            </p>
          )}
          {auth.estado === 'con-sesion' && auth.perfil.rol === 'encargado' && territorio.id > 0 && (
            <div className="mt-3">
              <PlazoTerritorio territorioId={territorio.id} dias={plazo} onCambio={onPlazo} />
            </div>
          )}
          <HistorialTerritorio key={territorio.id} territorioId={territorio.id} />
        </div>
      </div>
    </section>
  )
}

function fechaLarga(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
}

function haceCuanto(dias: number) {
  if (dias <= 0) return 'hoy'
  if (dias === 1) return 'ayer'
  if (dias < 60) return `hace ${dias} días`
  return `hace ${Math.floor(dias / 30)} meses`
}

function plazoEnTexto(dias: number) {
  return dias % 30 === 0 ? `${dias / 30} ${dias === 30 ? 'mes' : 'meses'}` : `${dias} días`
}
