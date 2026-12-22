import type { ReactNode } from 'react'
import { rangoSemana } from '../planilla/planilla'
import { COLOR_SIN_TIPO, type Tipo } from './territorios'
import type { DatosVista } from './useVista'
import { VISTAS, type Vista } from './vistas'

const NIVELES = [0, 1, 2, 3, 4]
const foco = 'outline-none focus-visible:ring-2 focus-visible:ring-(--yo)'

/** Los cuatro botones para cambiar cómo se ve el mapa, cada uno con una miniatura. */
export function SelectorVista({ vista, onElegir, className = '' }: { vista: Vista; onElegir: (v: Vista) => void; className?: string }) {
  return (
    <div role="group" aria-label="Vista del mapa" className={`vidrio grid grid-cols-4 gap-1 rounded-[2.25rem] p-3 ${className}`}>
      {VISTAS.map(({ id, nombre }) => (
        <button
          key={id}
          type="button"
          aria-pressed={vista === id}
          onClick={() => onElegir(id)}
          className={`flex min-w-0 flex-col items-center gap-1.5 rounded-3xl p-2 text-base leading-tight font-medium ${foco} ${vista === id ? 'pildora' : 'hover:bg-(--vidrio-elegido)'}`}
        >
          <Miniatura vista={id} />
          {nombre}
        </button>
      ))}
    </div>
  )
}

/** Doce manzanas de muestra, pintadas como en cada vista. */
const MANZANAS = Array.from({ length: 12 }, (_, i) => {
  const [col, fila] = [i % 4, Math.floor(i / 4)]
  const p = (x: number, y: number) => `${(x * 23 + y * 5 - 9).toFixed(1)} ${(y * 22 - x * 3 + 1).toFixed(1)}`
  return `M${p(col, fila)}L${p(col + 0.9, fila)}L${p(col + 0.9, fila + 0.88)}L${p(col, fila + 0.88)}Z`
})
const MUESTRA_TIPOS = ['#2563eb', '#16a34a', '#ca8a04']

function Miniatura({ vista }: { vista: Vista }) {
  const relleno = (i: number) => {
    if (vista === 'tipos') return MUESTRA_TIPOS[(i * 2 + Math.floor(i / 4)) % 3]
    if (vista === 'semana' && [1, 2, 6, 11].includes(i)) return 'var(--texto)'
    if (vista === 'calor') return `var(--calor-${(i * 3 + 1) % 5})`
    return 'var(--territorio)'
  }
  return (
    <svg viewBox="0 0 80 60" aria-hidden="true" className="block w-full max-w-20 rounded-2xl bg-fondo">
      {MANZANAS.map((d, i) => (
        <path key={i} d={d} fill={relleno(i)} fillOpacity={vista === 'tipos' ? 0.6 : 1} stroke="var(--territorio-borde)" strokeWidth="0.8" strokeLinejoin="round" />
      ))}
    </svg>
  )
}

/** Qué quiere decir cada color de la vista elegida. La normal no necesita explicación. */
export function LeyendaVista({
  datos,
  tipos,
  filtro,
  onFiltro,
}: {
  datos: DatosVista
  tipos: Tipo[]
  filtro: 'todos' | 'sin' | number
  onFiltro: (f: 'todos' | 'sin' | number) => void
}) {
  if (datos.vista === 'normal') return null
  if (datos.error)
    return (
      <Leyenda nombre={NOMBRES[datos.vista]}>
        <p role="alert" className="text-lg leading-snug">
          No se pudo cargar. Revisá la conexión y volvé a elegir la vista.
        </p>
      </Leyenda>
    )
  if (datos.vista === 'tipos') return <Tipos tipos={tipos} filtro={filtro} onFiltro={onFiltro} />
  if (datos.vista === 'semana') return <Semana {...datos.semana} />
  return <Calor {...datos.calor} fecha={datos.fecha} />
}

const NOMBRES: Record<Vista, string> = { normal: 'Vista normal', tipos: 'Vista por tipos', semana: 'Vista de la semana', calor: 'Vista de calor' }

function Leyenda({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <section aria-label={nombre} className="vidrio pointer-events-auto rounded-[2rem] p-4 compu:rounded-[2.25rem] compu:p-6">
      {children}
    </section>
  )
}
const titulo = 'px-1 font-titulo text-lg leading-tight font-medium tracking-tight text-balance compu:text-2xl'
const pastilla = (elegida: boolean) => `flex min-h-11 items-center gap-2 rounded-full px-4 text-base font-medium ${foco} ${elegida ? 'pildora' : 'bg-(--vidrio-elegido) hover:opacity-80'}`

function Tipos({ tipos, filtro, onFiltro }: { tipos: Tipo[]; filtro: 'todos' | 'sin' | number; onFiltro: (f: 'todos' | 'sin' | number) => void }) {
  if (tipos.length === 0)
    return (
      <Leyenda nombre={NOMBRES.tipos}>
        <p className="text-lg leading-snug">Todavía no hay tipos. El encargado los crea en Editar mapa.</p>
      </Leyenda>
    )
  const opciones = [
    { id: 'todos' as const, nombre: 'Todos', color: null },
    ...tipos,
    { id: 'sin' as const, nombre: 'Sin tipo', color: COLOR_SIN_TIPO },
  ]
  return (
    <Leyenda nombre={NOMBRES.tipos}>
      <div role="group" aria-label="Qué tipos se ven" className="flex flex-wrap gap-1.5">
        {opciones.map((t) => (
          <button key={t.id} type="button" aria-pressed={filtro === t.id} onClick={() => onFiltro(t.id)} className={pastilla(filtro === t.id)}>
            {t.color && <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full" style={{ background: t.color }} />}
            {t.nombre}
          </button>
        ))}
      </div>
    </Leyenda>
  )
}

function Semana({ cual, setCual, lunes, cuantos }: DatosVista['semana']) {
  return (
    <Leyenda nombre={NOMBRES.semana}>
      <p role="status" className={titulo}>
        {cuantos == null || !lunes
          ? 'Cargando…'
          : cuantos === 0
            ? 'Todavía no hay territorios en esa semana'
            : `${cuantos === 1 ? 'Sale 1 territorio' : `Salen ${cuantos} territorios`} en la semana del ${rangoSemana(lunes)}`}
      </p>
      <div role="group" aria-label="Qué semana" className="mt-3 flex gap-1.5">
        {(['Esta semana', 'La que viene'] as const).map((texto, i) => (
          <button key={texto} type="button" aria-pressed={cual === i} onClick={() => setCual(i as 0 | 1)} className={pastilla(cual === i)}>
            {texto}
          </button>
        ))}
      </div>
    </Leyenda>
  )
}

function Calor({ atras, setAtras, maximo, cuenta, fecha }: DatosVista['calor'] & { fecha: string }) {
  const cuando = atras === 0 ? `Hoy, ${diaYMes(fecha)}` : `Así estaba el ${diaYMes(fecha)}`
  return (
    <Leyenda nombre={NOMBRES.calor}>
      <p role="status" className={titulo}>
        {!cuenta
          ? 'Cargando…'
          : cuenta.esperan === 0
            ? 'Ningún territorio espera hace más de cuatro meses'
            : cuenta.esperan === 1
              ? '1 territorio espera hace más de cuatro meses'
              : `${cuenta.esperan} territorios esperan hace más de cuatro meses`}
      </p>
      {/* En el celular va todo en un renglón, para no tapar el mapa. */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5 px-1 text-sm text-suave compu:mt-4 compu:text-base">
        <span className="compu:order-2">Recién hecho</span>
        <span aria-hidden="true" className="flex min-w-0 flex-1 gap-0.5 compu:order-1 compu:basis-full">
          {NIVELES.map((n) => (
            <span key={n} className="h-3 flex-1 rounded-sm first:rounded-l-full last:rounded-r-full" style={{ background: `var(--calor-${n})` }} />
          ))}
        </span>
        <span className="compu:order-3">Más de seis meses</span>
      </div>
      {cuenta != null && cuenta.sinRegistro > 0 && (
        <p className="mt-1.5 flex items-center gap-2 px-1 text-sm text-suave compu:text-base">
          <span aria-hidden="true" className="h-3 w-6 shrink-0 rounded-sm border border-control" />
          {cuenta.sinRegistro} sin ninguna salida registrada
        </p>
      )}
      {maximo > 0 && (
        <label className="mt-1 flex items-center gap-3 px-1 text-base font-medium compu:mt-4 compu:block">
          <span className="w-32 shrink-0 leading-tight">{cuando}</span>
          <input
            type="range"
            aria-label="Fecha"
            aria-valuetext={cuando}
            min={0}
            max={maximo}
            value={maximo - atras}
            onChange={(e) => setAtras(maximo - Number(e.target.value))}
            className="block h-10 w-full min-w-0 cursor-pointer accent-primario compu:mt-1 compu:h-8"
          />
        </label>
      )}
    </Leyenda>
  )
}

function diaYMes(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })
}
