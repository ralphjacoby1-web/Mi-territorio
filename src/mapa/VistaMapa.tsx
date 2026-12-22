import type { ReactNode } from 'react'
import { rangoSemana } from '../planilla/planilla'
import { clasePestana, grupoPestanas } from '../salidas/estilos'
import { diaYMes } from '../salidas/salidas'
import { COLOR_SIN_TIPO, type Tipo } from './territorios'
import type { DatosVista } from './useVista'
import { VISTAS, type Vista } from './vistas'

const NIVELES = [0, 1, 2, 3, 4]

/** Los cuatro botones para cambiar cómo se ve el mapa, cada uno con una miniatura, y abajo lo que se puede elegir en cada una. */
export function PanelVista({
  datos,
  tipos,
  filtro,
  onFiltro,
  className = '',
}: {
  datos: DatosVista
  tipos: Tipo[]
  filtro: FiltroTipo
  onFiltro: (f: FiltroTipo) => void
  className?: string
}) {
  return (
    <section aria-label="Vista del mapa" className={`vidrio sobre-vidrio rounded-[28px] p-3.5 pb-3 ${className}`}>
      <h2 className="mb-2.5 px-1 text-[1.125rem] leading-tight font-bold tracking-[-0.022em]">Vista del mapa</h2>
      <div role="group" aria-label="Vistas" className="grid grid-cols-4 gap-2.5">
        {VISTAS.map(({ id, nombre }) => (
          <button
            key={id}
            type="button"
            aria-pressed={datos.vista === id}
            onClick={() => datos.elegir(id)}
            className={`min-w-0 rounded-[15px] text-center text-sm font-semibold ${datos.vista === id ? 'text-enlace' : ''}`}
          >
            <Miniatura vista={id} elegida={datos.vista === id} />
            {nombre}
          </button>
        ))}
      </div>
      <Leyenda datos={datos} tipos={tipos} filtro={filtro} onFiltro={onFiltro} />
    </section>
  )
}

export type FiltroTipo = 'todos' | 'sin' | number

/** Doce manzanas de muestra, pintadas como en cada vista. */
const MANZANAS = Array.from({ length: 12 }, (_, i) => {
  const [col, fila] = [i % 4, Math.floor(i / 4)]
  const p = (x: number, y: number) => `${(x * 23 + y * 5 - 9).toFixed(1)} ${(y * 22 - x * 3 + 1).toFixed(1)}`
  return `M${p(col, fila)}L${p(col + 0.9, fila)}L${p(col + 0.9, fila + 0.88)}L${p(col, fila + 0.88)}Z`
})
const MUESTRA_TIPOS = ['#0a7aff', '#34c759', '#ff9f0a', '#af52de']

function Miniatura({ vista, elegida }: { vista: Vista; elegida: boolean }) {
  const relleno = (i: number) => {
    if (vista === 'tipos') return MUESTRA_TIPOS[(i * 3 + Math.floor(i / 4)) % 4]
    if (vista === 'semana' && [1, 5, 6].includes(i)) return 'var(--azul)'
    if (vista === 'calor') return `var(--calor-${1 + ((i * 3 + 1) % 4)})`
    return null
  }
  return (
    <svg
      viewBox="0 0 80 60"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
      className={`mb-1.5 block h-[52px] w-full rounded-[15px] bg-white compu:h-[58px] dark:bg-[#5a6879] ${elegida ? 'ring-3 ring-(--azul)' : 'ring-1 ring-borde'}`}
    >
      <path d="M-4 66 18-6" fill="none" stroke="var(--avenida-muestra)" strokeWidth="7" />
      {MANZANAS.map((d, i) => (
        <g key={i}>
          <path d={d} fill="var(--fondo)" />
          <path d={d} fill={relleno(i) ?? 'none'} fillOpacity={vista === 'tipos' ? 0.55 : 0.85} stroke="var(--territorio-borde)" strokeWidth="1" strokeLinejoin="round" />
        </g>
      ))}
    </svg>
  )
}

/** Qué quiere decir cada color de la vista elegida. La normal no necesita explicación. */
function Leyenda({ datos, tipos, filtro, onFiltro }: { datos: DatosVista; tipos: Tipo[]; filtro: FiltroTipo; onFiltro: (f: FiltroTipo) => void }) {
  if (datos.vista === 'normal') return null
  let contenido: ReactNode
  if (datos.error)
    contenido = (
      <p role="alert" className="text-base">
        No se pudo cargar. Revisá la conexión y volvé a elegir la vista.
      </p>
    )
  else if (datos.vista === 'tipos') contenido = <Tipos tipos={tipos} filtro={filtro} onFiltro={onFiltro} />
  else if (datos.vista === 'semana') contenido = <Semana {...datos.semana} />
  else contenido = <Calor {...datos.calor} fecha={datos.fecha} />
  return <div className="mt-3 rounded-[20px] bg-tarjeta p-3.5">{contenido}</div>
}

const titulo = 'text-lg leading-snug font-semibold text-balance'

function Tipos({ tipos, filtro, onFiltro }: { tipos: Tipo[]; filtro: FiltroTipo; onFiltro: (f: FiltroTipo) => void }) {
  if (tipos.length === 0) return <p className="text-base">Todavía no hay tipos. El encargado los crea en Editar mapa.</p>
  const opciones = [{ id: 'todos' as const, nombre: 'Todos', color: null }, ...tipos, { id: 'sin' as const, nombre: 'Sin tipo', color: COLOR_SIN_TIPO }]
  return (
    <div role="group" aria-label="Qué tipos se ven" className="flex flex-wrap gap-1.5">
      {opciones.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={filtro === t.id}
          onClick={() => onFiltro(t.id)}
          className={`flex min-h-10 items-center gap-2 rounded-xl px-3 text-base font-semibold ${filtro === t.id ? 'bg-primario text-white' : 'bg-relieve hover:bg-(--relieve-fuerte)'}`}
        >
          {t.color && <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full border border-white/70" style={{ background: t.color }} />}
          {t.nombre}
        </button>
      ))}
    </div>
  )
}

function Semana({ cual, setCual, lunes, cuantos }: DatosVista['semana']) {
  return (
    <>
      <p role="status" className={titulo}>
        {cuantos == null || !lunes
          ? 'Cargando…'
          : cuantos === 0
            ? 'Todavía no hay territorios en esa semana'
            : `${cuantos === 1 ? 'Sale 1 territorio' : `Salen ${cuantos} territorios`} en la semana del ${rangoSemana(lunes)}`}
      </p>
      <div role="group" aria-label="Qué semana" className={`mt-3 ${grupoPestanas}`}>
        {(['Esta semana', 'La que viene'] as const).map((texto, i) => (
          <button key={texto} type="button" aria-pressed={cual === i} onClick={() => setCual(i as 0 | 1)} className={clasePestana(cual === i)}>
            {texto}
          </button>
        ))}
      </div>
    </>
  )
}

function Calor({ atras, setAtras, maximo, cuenta, fecha }: DatosVista['calor'] & { fecha: string }) {
  const cuando = atras === 0 ? `Hoy, ${diaYMes(fecha)}` : `Así estaba el ${diaYMes(fecha)}`
  return (
    <>
      <p role="status" className={titulo}>
        {!cuenta
          ? 'Cargando…'
          : cuenta.esperan === 0
            ? 'Ningún territorio espera hace más de cuatro meses'
            : cuenta.esperan === 1
              ? '1 territorio espera hace más de cuatro meses'
              : `${cuenta.esperan} territorios esperan hace más de cuatro meses`}
      </p>
      <div aria-hidden="true" className="mt-3 flex gap-0.5">
        {NIVELES.map((n) => (
          <span key={n} className="h-3 flex-1 rounded-[3px] first:rounded-l-md last:rounded-r-md" style={{ background: `var(--calor-${n})` }} />
        ))}
      </div>
      <p className="mt-1 flex justify-between gap-3 text-sm text-suave">
        <span>Recién hecho</span>
        <span>Más de seis meses</span>
      </p>
      {cuenta != null && cuenta.sinRegistro > 0 && (
        <p className="mt-1.5 flex items-center gap-2 text-sm text-suave">
          <span aria-hidden="true" className="h-3 w-6 shrink-0 rounded-[3px] border border-control" />
          {cuenta.sinRegistro} sin ninguna salida registrada
        </p>
      )}
      {maximo > 0 && (
        <label className="mt-2 block text-base font-semibold">
          {cuando}
          <input
            type="range"
            aria-label="Fecha"
            aria-valuetext={cuando}
            min={0}
            max={maximo}
            value={maximo - atras}
            onChange={(e) => setAtras(maximo - Number(e.target.value))}
            className="block h-9 w-full min-w-0 cursor-pointer"
          />
        </label>
      )}
    </>
  )
}
