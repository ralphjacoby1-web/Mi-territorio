import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { Accion, Acciones } from '../Piezas'
import { aviso, campo, etiqueta } from '../salidas/estilos'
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
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className={`${etiqueta} min-w-44`}>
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
        <Acciones className="min-w-0 flex-1 basis-72 compu:max-w-md">
          <Accion icono="bajar" principal disabled={ocupado} aria-label="Bajar JPG" onClick={() => exportar('jpg', () => aJpg(dibujarPlanilla(titulo, filas)))}>
            JPG
          </Accion>
          <Accion icono="bajar" disabled={ocupado} onClick={() => exportar('pdf', () => aPdf(dibujarPlanilla(titulo, filas)))}>
            PDF
          </Accion>
          <Accion icono="planilla" disabled={ocupado} onClick={() => exportar('xlsx', () => aExcel(titulo, filas))}>
            Excel
          </Accion>
          <Accion
            icono="imprimir"
            disabled={ocupado}
            onClick={() => void hacer(async () => setImpresion(dibujarPlanilla(titulo, filas).toDataURL('image/png')), 'No se pudo preparar la impresión.')}
          >
            Imprimir
          </Accion>
        </Acciones>
      </div>
      {error && (
        <p role="alert" className="mb-3 text-lg text-peligro">
          {error}
        </p>
      )}
      {sueltas.length > 0 && (
        <p className={`mb-3 ${aviso}`}>
          No {sueltas.length === 1 ? 'aparece 1 salida suelta que está incompleta' : `aparecen ${sueltas.length} salidas sueltas que están incompletas`}.{' '}
          <Link to="/salidas" className="underline">
            Ver en Salidas
          </Link>
        </p>
      )}
      <div className="overflow-hidden rounded-2xl">
        <TablaPlanilla titulo={titulo} filas={filas} />
      </div>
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
