import { useMemo } from 'react'
import type { Territorio } from '../mapa/territorios'
import { botonPrincipal, tarjeta } from '../salidas/estilos'
import { BajarExcel } from './BajarExcel'
import { aExcelTabla, informeDelAnio } from './exportar'
import { delAnio, losQueEsperan, MESES, mesesDe, textoEspera, type Base, type MesDelAnio, type Registro } from './reportes'

const LADO = 200
const CALOR = [0, 1, 2, 3, 4]

/** Los doce mapas del año: cada territorio se enciende cuanto más lleva sin trabajarse. */
export function ElAnio({
  anio,
  hoy,
  base,
  registros,
  onMes,
  onTerritorio,
}: {
  anio: number
  hoy: string
  base: Base
  /** Los del año y los del anterior. */
  registros: Registro[]
  onMes: (mes: number) => void
  onTerritorio: (numero: number) => void
}) {
  const { territorios, primerAnio } = base
  const suyos = useMemo(() => delAnio(registros, anio), [registros, anio])
  const meses = useMemo(() => mesesDe(registros, territorios, anio, hoy, primerAnio), [registros, territorios, anio, hoy, primerAnio])
  const { esperan, sinRegistro } = useMemo(() => losQueEsperan(registros, base, anio, hoy), [registros, base, anio, hoy])
  const dibujos = useMemo(() => dibujar(territorios), [territorios])
  const existen = new Set(territorios.map((t) => t.numero))
  const hechos = new Set(suyos.filter((r) => existen.has(r.numero)).map((r) => r.numero)).size
  const primeros = esperan.slice(0, 5)
  const actual = hoy.startsWith(String(anio))

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <section aria-label={`Resumen de ${anio}`} className={tarjeta}>
          <p className="text-7xl leading-none font-semibold tracking-tighter">{hechos}</p>
          <p className="mt-2 text-xl leading-tight font-semibold">
            de {territorios.length} territorios se trabajaron {actual ? 'este año' : `en ${anio}`}
          </p>
          <p className="mt-2 mb-4 text-lg text-suave">
            {suyos.length === 1 ? 'En total, 1 vez.' : `En total, ${suyos.length} veces.`}
          </p>
          <BajarExcel nombre={`informe-${anio}`} armar={() => aExcelTabla(informeDelAnio(suyos, territorios, anio))} className={`${botonPrincipal} w-full`}>
            Descargar el informe
          </BajarExcel>
        </section>
        <section aria-labelledby="los-que-esperan" className={tarjeta}>
          <h2 id="los-que-esperan" className="mb-2 font-titulo text-2xl leading-tight font-medium tracking-tight">
            Los que más esperan
          </h2>
          {primeros.length === 0 && <p className="text-lg text-suave">Todavía no hay salidas registradas.</p>}
          <ol>
            {primeros.map((e) => (
              <li key={e.numero} className="border-t border-borde first:border-0">
                <button
                  type="button"
                  onClick={() => onTerritorio(e.numero)}
                  aria-label={`Territorio ${e.numero}, ${textoEspera(e.dias)}. Ver su historial`}
                  className="flex min-h-12 w-full items-center gap-3 rounded-xl text-left hover:bg-relieve"
                >
                  <span className="w-11 text-xl font-semibold tabular-nums">{e.numero}</span>
                  <span className="h-2.5 flex-1">
                    <span className="block h-full min-w-1 rounded-r-sm bg-(--calor-2)" style={{ width: `${(e.dias / Math.max(1, primeros[0].dias)) * 100}%` }} />
                  </span>
                  <span className="w-20 text-right text-base">{textoEspera(e.dias)}</span>
                </button>
              </li>
            ))}
          </ol>
          {sinRegistro > 0 && (
            <p className="mt-2 text-base text-suave">
              {sinRegistro === 1 ? 'Otro territorio no tiene' : `Otros ${sinRegistro} territorios no tienen`} ninguna salida registrada.
            </p>
          )}
        </section>
      </div>
      <section aria-label={`Los doce meses de ${anio}`} className={tarjeta}>
        <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-base text-suave">
          <span className="flex items-center gap-2">
            Recién hecho
            <span aria-hidden="true" className="flex gap-0.5">
              {CALOR.map((n) => (
                <span key={n} className="h-3.5 w-6 first:rounded-l-md last:rounded-r-md" style={{ background: `var(--calor-${n})` }} />
              ))}
            </span>
            Más de 6 meses
          </span>
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-3.5 w-6 rounded-md border border-control" />
            Sin registro
          </span>
        </div>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 xl:grid-cols-4">
          {meses.map((m) => (
            <li key={m.mes}>
              <Mes mes={m} dibujos={dibujos} onElegir={() => onMes(m.mes)} />
            </li>
          ))}
        </ul>
        <p className="mt-4 text-base text-suave">Cada mapa muestra cómo terminó el mes. Tocá uno para ver su historial.</p>
      </section>
    </div>
  )
}

function Mes({ mes: { mes, futuro, hechos, niveles }, dibujos, onElegir }: { mes: MesDelAnio; dibujos: Map<number, string>; onElegir: () => void }) {
  const nombre = MESES[mes - 1]
  // Un solo trazo por color: son más de cien territorios en cada uno de los doce mapas.
  const trazos = ['', '', '', '', '', '']
  for (const [numero, d] of dibujos) trazos[niveles.get(numero) ?? 5] += d
  const mapa = (
    <svg viewBox={`0 0 ${LADO} ${LADO}`} aria-hidden="true" className={`block w-full ${futuro ? 'opacity-40' : ''}`}>
      {trazos.map(
        (d, i) => d && <path key={i} d={d} fill={i < 5 ? `var(--calor-${i})` : 'none'} stroke={i < 5 ? 'var(--tarjeta)' : 'var(--control)'} strokeWidth="0.7" strokeLinejoin="round" />,
      )}
    </svg>
  )
  const pie = (
    <span className="mt-1 flex flex-wrap justify-between gap-x-2 text-base">
      <span className="font-semibold">{nombre}</span>
      {!futuro && <span className="text-suave">{hechos === 1 ? '1 hecho' : `${hechos} hechos`}</span>}
    </span>
  )
  if (futuro)
    return (
      <div className="p-2 text-suave">
        {mapa}
        {pie}
      </div>
    )
  return (
    <button
      type="button"
      onClick={onElegir}
      aria-label={`${nombre}: ${hechos === 1 ? '1 territorio hecho' : `${hechos} territorios hechos`}. Ver su historial`}
      className="block w-full rounded-2xl p-2 text-left hover:bg-relieve"
    >
      {mapa}
      {pie}
    </button>
  )
}

/** El contorno de cada territorio, en un cuadrado de LADO x LADO. */
function dibujar(territorios: Territorio[]): Map<number, string> {
  const puntos = territorios.flatMap((t) => t.limite.coordinates[0])
  if (puntos.length === 0) return new Map()
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of puntos) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const achatar = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
  const [ancho, alto] = [(x1 - x0) * achatar, y1 - y0]
  const escala = (LADO - 8) / Math.max(ancho, alto, 1e-9)
  const [dx, dy] = [(LADO - ancho * escala) / 2, (LADO - alto * escala) / 2]
  return new Map(
    territorios.map((t) => [
      t.numero,
      `M${t.limite.coordinates[0].map(([x, y]) => `${((x - x0) * achatar * escala + dx).toFixed(1)} ${((y1 - y) * escala + dy).toFixed(1)}`).join('L')}Z`,
    ]),
  )
}
