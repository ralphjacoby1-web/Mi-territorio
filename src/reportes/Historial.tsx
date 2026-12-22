import { useMemo, useState } from 'react'
import { ordenarGrupos } from '../planilla/planilla'
import { boton, botonPrincipal, campo, clasePestana, etiqueta, tarjeta } from '../salidas/estilos'
import { horaCorta, type TerritorioPersonal } from '../salidas/salidas'
import { BajarExcel } from './BajarExcel'
import { BarrasMeses, BarrasNombres } from './Barras'
import { aExcelTabla, tablaHistorial, tablaPersonales } from './exportar'
import { contar, delAnio, fechaCorta, fechaNumeros, filtrar, mesDe, MESES, personalesDelAnio, SIN_TIPO, TODA, type Base, type Filtros, type Registro } from './reportes'

const DE_A = 50
/** En el celular cada fila es una tarjeta: la tabla no entra a lo ancho. */
const fila = 'border-t border-borde max-md:flex max-md:flex-wrap max-md:gap-x-3 max-md:py-3'
const celda = 'py-2.5 pr-3 align-top max-md:p-0'
const encabezado = 'py-2 pr-3 text-left font-semibold'

/** Todo lo que se trabajó en el año, en una tabla que se filtra con los gráficos o con las listas. */
export function Historial({
  anio,
  base,
  registros,
  mes,
  territorio,
  onMes,
  onTerritorio,
  onQuitar,
}: {
  anio: number
  base: Base
  registros: Registro[]
  mes: number | null
  territorio: number | null
  onMes: (mes: number | null) => void
  onTerritorio: (numero: number | null) => void
  /** Saca el mes y el territorio. */
  onQuitar: () => void
}) {
  const [que, setQue] = useState<'salidas' | 'personales'>('salidas')
  return (
    <>
      <div role="group" aria-label="Qué historial" className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="flex flex-wrap gap-1">
          {(['salidas', 'personales'] as const).map((q) => (
            <button key={q} type="button" aria-pressed={que === q} onClick={() => setQue(q)} className={clasePestana(que === q)}>
              {q === 'salidas' ? 'Salidas' : 'Territorios personales'}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-lg font-medium">
          Territorio
          <input
            value={territorio ?? ''}
            onChange={(e) => onTerritorio(Number(e.target.value.replace(/\D/g, '')) || null)}
            inputMode="numeric"
            placeholder="Todos"
            className={`${campo} max-w-28`}
          />
        </label>
      </div>
      {que === 'salidas' ? (
        <DeSalidas anio={anio} base={base} registros={registros} mes={mes} territorio={territorio} onMes={onMes} onQuitar={onQuitar} />
      ) : (
        <DePersonales anio={anio} personales={base.personales} territorio={territorio} />
      )}
    </>
  )
}

function DeSalidas({ anio, base, registros, mes, territorio, onMes, onQuitar }: Omit<Parameters<typeof Historial>[0], 'onTerritorio'>) {
  const [otros, setOtros] = useState({ conductor: '', grupo: '', tipo: '', sinCerrar: false })
  const [cuantos, setCuantos] = useState(DE_A)
  const suyos = useMemo(() => delAnio(registros, anio), [registros, anio])
  const filtros: Filtros = { ...otros, mes, territorio }
  const cambiar = (c: Partial<typeof otros>) => setOtros((o) => ({ ...o, ...c }))
  const visibles = filtrar(suyos, filtros)
  const hayFiltros = mes != null || territorio != null || otros.sinCerrar || Boolean(otros.conductor || otros.grupo || otros.tipo)

  const porMes = Array<number>(12).fill(0)
  for (const r of filtrar(suyos, filtros, 'mes')) porMes[mesDe(r.fecha) - 1]++
  const conductores = [...new Set(suyos.map((r) => r.conductor))].sort((a, b) => a.localeCompare(b, 'es'))
  const tipos = [...new Set(suyos.map((r) => r.tipo))].sort((a, b) => a.localeCompare(b, 'es'))

  if (suyos.length === 0) return <p className="text-xl">No hay salidas hechas en {anio}.</p>
  return (
    <>
      <p className="mb-3 text-base text-suave">Tocá una barra para filtrar la tabla. Cada número es la cantidad de territorios trabajados.</p>
      <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <section className={tarjeta}>
          <h2 className="mb-2 font-titulo text-xl leading-tight font-medium tracking-tight">Por mes</h2>
          <BarrasMeses cantidades={porMes} elegido={mes} onElegir={onMes} />
        </section>
        <section className={tarjeta}>
          <h2 className="mb-2 font-titulo text-xl leading-tight font-medium tracking-tight">Por conductor</h2>
          <BarrasNombres
            titulo="Por conductor"
            datos={contar(filtrar(suyos, filtros, 'conductor').map((r) => r.conductor))}
            elegido={otros.conductor}
            onElegir={(conductor) => cambiar({ conductor })}
          />
        </section>
        <section className={tarjeta}>
          <h2 className="mb-2 font-titulo text-xl leading-tight font-medium tracking-tight">Por grupo</h2>
          <BarrasNombres
            titulo="Por grupo"
            datos={contar(filtrar(suyos, filtros, 'grupo').flatMap((r) => r.grupos))}
            elegido={otros.grupo}
            onElegir={(grupo) => cambiar({ grupo })}
          />
        </section>
      </div>
      <section aria-label="Historial en tabla" className={tarjeta}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <label className={etiqueta}>
            Mes
            <select value={mes ?? ''} onChange={(e) => onMes(Number(e.target.value) || null)} className={campo}>
              <option value="">Todos</option>
              {MESES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <Lista titulo="Conductor" valor={otros.conductor} opciones={conductores} onCambio={(conductor) => cambiar({ conductor })} />
          <Lista titulo="Grupo" valor={otros.grupo} opciones={[TODA, ...ordenarGrupos(base.grupos).map((g) => g.nombre)]} onCambio={(grupo) => cambiar({ grupo })} />
          <Lista titulo="Tipo" valor={otros.tipo} opciones={tipos} onCambio={(tipo) => cambiar({ tipo })} />
        </div>
        <div className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex min-h-11 items-center gap-2 text-lg">
            <input type="checkbox" className="size-5" checked={otros.sinCerrar} onChange={(e) => cambiar({ sinCerrar: e.target.checked })} />
            Solo las que faltan cerrar
          </label>
          {hayFiltros && (
            <button
              type="button"
              className={boton}
              onClick={() => {
                setOtros({ conductor: '', grupo: '', tipo: '', sinCerrar: false })
                onQuitar()
              }}
            >
              Quitar los filtros
            </button>
          )}
          <BajarExcel nombre={`historial-${anio}`} armar={() => aExcelTabla(tablaHistorial(visibles))} className={botonPrincipal}>
            Bajar Excel
          </BajarExcel>
        </div>
        <p role="status" className="mb-2 text-lg font-semibold">
          {visibles.length === 0 ? 'No hay nada con esos filtros.' : visibles.length === 1 ? '1 territorio trabajado' : `${visibles.length} territorios trabajados`}
        </p>
        {visibles.length > 0 && (
          <table role="table" aria-label="Historial" className="w-full text-base max-md:block">
            <thead role="rowgroup" className="max-md:sr-only">
              <tr role="row">
                {['Territorio', 'Fecha', 'Conductor', 'Grupo', 'Lugar', 'Tipo', 'Estado'].map((t) => (
                  <th key={t} role="columnheader" scope="col" className={encabezado}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="max-md:block">
              {visibles.slice(0, cuantos).map((r) => (
                <tr key={r.clave} role="row" className={fila}>
                  <td role="cell" className={`${celda} text-lg font-semibold tabular-nums`}>
                    {r.numero}
                  </td>
                  <td role="cell" className={celda}>
                    {fechaCorta(r.fecha)}, {horaCorta(r.hora)}
                  </td>
                  <td role="cell" className={celda}>
                    {r.conductor}
                  </td>
                  <td role="cell" className={celda}>
                    {r.grupos.join(', ')}
                  </td>
                  <td role="cell" className={celda}>
                    {r.lugar}
                  </td>
                  <td role="cell" className={`${celda} whitespace-nowrap text-suave ${r.tipo === SIN_TIPO ? 'max-md:hidden' : ''}`}>
                    {r.tipo}
                  </td>
                  <td role="cell" className={`${celda} ${r.cerrada ? 'text-suave max-md:hidden' : 'font-semibold whitespace-nowrap'}`}>
                    {r.cerrada ? 'Cerrada' : 'Sin cerrar'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {visibles.length > cuantos && (
          <button type="button" className={`${boton} mt-3`} onClick={() => setCuantos(cuantos + DE_A)}>
            Ver más (faltan {visibles.length - cuantos})
          </button>
        )}
      </section>
    </>
  )
}

function Lista({ titulo, valor, opciones, onCambio }: { titulo: string; valor: string; opciones: string[]; onCambio: (v: string) => void }) {
  return (
    <label className={etiqueta}>
      {titulo}
      <select value={valor} onChange={(e) => onCambio(e.target.value)} className={campo}>
        <option value="">Todos</option>
        {opciones.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  )
}

function DePersonales({ anio, personales, territorio }: { anio: number; personales: TerritorioPersonal[]; territorio: number | null }) {
  const visibles = personalesDelAnio(personales, anio).filter((p) => territorio == null || p.numero === territorio)
  if (visibles.length === 0) return <p className="text-xl">No hay territorios personales {territorio == null ? `en ${anio}` : 'con ese número'}.</p>
  return (
    <section aria-label="Territorios personales" className={tarjeta}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg text-suave">Los que alguien tuvo en algún momento de {anio}.</p>
        <BajarExcel nombre={`territorios-personales-${anio}`} armar={() => aExcelTabla(tablaPersonales(visibles))} className={botonPrincipal}>
          Bajar Excel
        </BajarExcel>
      </div>
      <div className="overflow-x-auto">
        <table aria-label="Territorios personales" className="w-full text-base max-md:text-sm">
          <thead>
            <tr>
              {['Territorio', 'Nombre', 'Entregado', 'Devuelto'].map((t) => (
                <th key={t} scope="col" className="py-2 pr-2 text-left font-semibold">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((p) => (
              <tr key={`${p.numero}-${p.publicador}-${p.fecha_entrega}`} className="border-t border-borde">
                <td className="py-2.5 pr-2 text-lg font-semibold tabular-nums">{p.numero}</td>
                <td className="py-2.5 pr-2">{p.publicador}</td>
                <td className="py-2.5 pr-2 tabular-nums">{fechaNumeros(p.fecha_entrega)}</td>
                <td className="py-2.5 tabular-nums">{p.fecha_devolucion ? fechaNumeros(p.fecha_devolucion) : <strong>Lo tiene</strong>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
