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
      className="absolute bottom-3 left-3 z-[500] max-h-[70%] w-[min(340px,calc(100%-24px))] overflow-y-auto rounded-2xl border border-neutral-300 bg-white/95 p-4 text-neutral-900 shadow-xl backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95 dark:text-neutral-50"
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold">Territorio {territorio.numero}</h2>
          {territorio.nombre && <p className="truncate text-lg">{territorio.nombre}</p>}
        </div>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar la ficha"
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-2xl hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          ×
        </button>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-lg">
        <dt className="text-neutral-600 dark:text-neutral-400">Tipo</dt>
        <dd className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block size-3.5 shrink-0 rounded-full"
            style={{ background: territorio.tipo_color ?? COLOR_SIN_TIPO }}
          />
          {territorio.tipo ?? 'Sin tipo'}
        </dd>
        <dt className="text-neutral-600 dark:text-neutral-400">Última vez</dt>
        <dd>{territorio.ultima_vez ? `${fechaLarga(territorio.ultima_vez)} (${haceCuanto(dias!)})` : 'Todavía no hay salidas registradas'}</dd>
        {calles && calles.borde.length > 0 && (
          <>
            <dt className="text-neutral-600 dark:text-neutral-400">Entre</dt>
            <dd>{calles.borde.map(calleCorta).join(', ')}</dd>
          </>
        )}
        {calles && calles.dentro.length > 0 && (
          <>
            <dt className="text-neutral-600 dark:text-neutral-400">Adentro</dt>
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
