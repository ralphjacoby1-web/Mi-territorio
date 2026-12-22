import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { boton, botonPrincipal, campo } from '../salidas/estilos'
import { textoDeError, type Grupo, type Salida } from '../salidas/salidas'
import { aExcel, aJpg, aPdf, bajar, dibujarPlanilla } from './exportar'
import { faltaEnSalida, filasPlanilla, ordenarGrupos, tituloPlanilla } from './planilla'
import { TablaPlanilla } from './TablaPlanilla'

/** La planilla de una semana, para mirarla por grupo, bajarla o imprimirla. */
export function VistaPlanilla({ lunes, salidas, grupos }: { lunes: string; salidas: Salida[]; grupos: Grupo[] }) {
  const [grupoId, setGrupoId] = useState<number | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [impresion, setImpresion] = useState('')

  // Una salida suelta sin completar no frena la planilla de la semana: queda afuera y se avisa.
  const sueltas = salidas.filter((s) => s.semana_id == null && faltaEnSalida(s).length > 0)
  const grupo = grupos.find((g) => g.id === grupoId)
  const titulo = tituloPlanilla(lunes, grupo?.nombre)
  const filas = filasPlanilla(
    salidas.filter((s) => !sueltas.includes(s)),
    grupoId,
  )
  const archivo = `planilla-${lunes}${grupo ? `-${grupo.nombre.toLowerCase().replace(/\s+/g, '-')}` : ''}`

  async function hacer(accion: () => Promise<void>, siFalla: string) {
    setError('')
    setOcupado(true)
    try {
      await accion()
    } catch (err) {
      setError(textoDeError(err, siFalla))
    } finally {
      setOcupado(false)
    }
  }
  const exportar = (extension: string, armar: () => Promise<Blob>) =>
    void hacer(async () => bajar(await armar(), `${archivo}.${extension}`), 'No se pudo armar el archivo.')

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-lg font-medium">
          Grupo
          <select value={grupoId ?? ''} onChange={(e) => setGrupoId(e.target.value ? Number(e.target.value) : null)} className={campo}>
            <option value="">Todos</option>
            {ordenarGrupos(grupos).map((g) => (
              <option key={g.id} value={g.id}>
                {g.nombre}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={ocupado} className={botonPrincipal} onClick={() => exportar('jpg', () => aJpg(dibujarPlanilla(titulo, filas)))}>
          Bajar JPG
        </button>
        <button type="button" disabled={ocupado} className={boton} onClick={() => exportar('pdf', () => aPdf(dibujarPlanilla(titulo, filas)))}>
          PDF
        </button>
        <button type="button" disabled={ocupado} className={boton} onClick={() => exportar('xlsx', () => aExcel(titulo, filas))}>
          Excel
        </button>
        <button
          type="button"
          disabled={ocupado}
          className={boton}
          onClick={() => void hacer(async () => setImpresion(dibujarPlanilla(titulo, filas).toDataURL('image/png')), 'No se pudo preparar la impresión.')}
        >
          Imprimir
        </button>
      </div>
      {error && (
        <p role="alert" className="mb-3 text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {sueltas.length > 0 && (
        <p className="mb-3 rounded-2xl bg-amber-100 px-4 py-2.5 text-lg text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          No {sueltas.length === 1 ? 'aparece 1 salida suelta que está incompleta' : `aparecen ${sueltas.length} salidas sueltas que están incompletas`}.{' '}
          <Link to="/salidas" className="underline">
            Ver en Salidas
          </Link>
        </p>
      )}
      <TablaPlanilla titulo={titulo} filas={filas} />
      {/* Fuera de la ventana: adentro, la hoja quedaría recortada a su tamaño. */}
      {impresion &&
        createPortal(
          <img
            src={impresion}
            alt=""
            className="hoja-impresion"
            onLoad={() => {
              window.print()
              setImpresion('')
            }}
          />,
          document.body,
        )}
    </>
  )
}
