import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { EditorSemana } from '../planilla/EditorSemana'
import { aExcel, aJpg, aPdf, bajar, dibujarPlanilla } from '../planilla/exportar'
import { HorariosFijos } from '../planilla/HorariosFijos'
import {
  borrarBorrador,
  borrarSemana,
  cargarFijas,
  cargarSemana,
  DIAS,
  diaDe,
  faltaEnSalida,
  filaDeSalida,
  filasNuevas,
  filasPlanilla,
  guardarBorrador,
  lunesDe,
  ordenarGrupos,
  rangoSemana,
  sumarDias,
  tituloPlanilla,
  type SalidaFija,
} from '../planilla/planilla'
import { TablaPlanilla } from '../planilla/TablaPlanilla'
import { boton, botonActivo, botonPeligro, botonPrincipal, campo } from '../salidas/estilos'
import {
  cargarConductores,
  cargarGrupos,
  cargarLugares,
  cargarPersonales,
  cargarSalidas,
  horaCorta,
  hoyLocal,
  textoDeError,
  type Grupo,
  type Lugar,
  type Persona,
  type Salida,
  type TerritorioPersonal,
} from '../salidas/salidas'

type Datos = {
  territorios: Territorio[]
  lugares: Lugar[]
  grupos: Grupo[]
  conductores: Persona[]
  personales: TerritorioPersonal[]
  fijas: SalidaFija[]
}

type Semana = { lunes: string; id: number | null; salidas: Salida[] }

/** Pantalla del encargado: armar la semana completa y sacar la planilla. */
export function PlanillaPage() {
  const auth = useAuth()
  const usuarioId = auth.estado === 'con-sesion' ? auth.perfil.id : ''
  const [parametros, setParametros] = useSearchParams()
  const pedida = parametros.get('semana')
  const lunes = lunesDe(pedida && /^\d{4}-\d{2}-\d{2}$/.test(pedida) && !Number.isNaN(Date.parse(pedida)) ? pedida : hoyLocal())

  const [datos, setDatos] = useState<Datos | null>(null)
  const [semana, setSemana] = useState<Semana | null>(null)
  const [error, setError] = useState(false)
  const [pestana, setPestana] = useState<'planilla' | 'horarios'>('planilla')
  const [cambiando, setCambiando] = useState(false)

  useEffect(() => {
    let vigente = true
    Promise.all([
      cargarTerritorios(auth.client),
      cargarLugares(auth.client),
      cargarGrupos(auth.client),
      cargarConductores(auth.client),
      cargarPersonales(auth.client),
      cargarFijas(auth.client),
    ])
      .then(([territorios, lugares, grupos, conductores, personales, fijas]) => {
        if (vigente) setDatos({ territorios, lugares, grupos, conductores, personales, fijas })
      })
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [auth.client])

  const traerSemana = useCallback(async (): Promise<Semana> => {
    const [id, salidas] = await Promise.all([
      cargarSemana(auth.client, lunes),
      cargarSalidas(auth.client, { desde: lunes, hasta: sumarDias(lunes, 6) }),
    ])
    return { lunes, id, salidas }
  }, [auth.client, lunes])

  useEffect(() => {
    let vigente = true
    traerSemana()
      .then((s) => vigente && setSemana(s))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [traerSemana])

  function irA(fecha: string) {
    setCambiando(false)
    setParametros({ semana: lunesDe(fecha) }, { replace: true })
  }

  async function recargar() {
    try {
      setSemana(await traerSemana())
      setCambiando(false)
    } catch {
      setError(true)
    }
  }

  if (error)
    return (
      <p role="alert" className="text-xl text-red-700 dark:text-red-400">
        No se pudo cargar la planilla. Revisá la conexión y volvé a entrar.
      </p>
    )
  if (!datos)
    return (
      <p role="status" className="text-xl">
        Cargando la planilla…
      </p>
    )

  const actual = semana?.lunes === lunes ? semana : null
  const agregarLugar = (l: Lugar) => setDatos((d) => (d ? { ...d, lugares: [...d.lugares, l].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) } : d))
  const agregarGrupo = (g: Grupo) => setDatos((d) => (d ? { ...d, grupos: [...d.grupos, g] } : d))
  const listas = {
    territorios: datos.territorios,
    lugares: datos.lugares,
    grupos: datos.grupos,
    conductores: datos.conductores,
    personales: datos.personales,
    onLugarNuevo: agregarLugar,
    onGrupoNuevo: agregarGrupo,
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Planilla</h1>
        <Link to="/" className="text-lg underline">
          Volver al inicio
        </Link>
      </div>
      <div role="tablist" aria-label="Qué ver" className="mb-5 flex flex-wrap gap-2">
        {(['planilla', 'horarios'] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={pestana === p} onClick={() => setPestana(p)} className={pestana === p ? botonActivo : boton}>
            {p === 'planilla' ? 'Semana' : 'Horarios fijos'}
          </button>
        ))}
      </div>

      {pestana === 'horarios' ? (
        <HorariosFijos
          fijas={datos.fijas}
          grupos={datos.grupos}
          onGrupoNuevo={agregarGrupo}
          onCambio={async () => {
            const fijas = await cargarFijas(auth.client)
            setDatos((d) => (d ? { ...d, fijas } : d))
          }}
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => irA(sumarDias(lunes, -7))} className={boton} aria-label="Semana anterior">
              ←
            </button>
            <h2 className="order-first w-full text-xl font-bold sm:order-none sm:w-auto">Semana del {rangoSemana(lunes)}</h2>
            <button type="button" onClick={() => irA(sumarDias(lunes, 7))} className={boton} aria-label="Semana siguiente">
              →
            </button>
            <label className="flex items-center gap-2 text-lg">
              <span className="sr-only">Ir a la semana de esta fecha</span>
              <input type="date" value={lunes} onChange={(e) => e.target.value && irA(e.target.value)} className={campo} />
            </label>
          </div>
          {!actual ? (
            <p role="status" className="text-xl">
              Cargando la semana…
            </p>
          ) : actual.id == null ? (
              <>
                <p className="mb-4 text-lg">
                  Completá las salidas de cada día. Cuando estén todas, se crea la semana y la planilla se llena sola.
                </p>
                <EditorSemana
                  key={lunes}
                  lunes={lunes}
                  nueva
                  filasIniciales={filasNuevas(datos.fijas, lunes, usuarioId)}
                  {...listas}
                  onFijaNueva={(f) =>
                    setDatos((d) => (d ? { ...d, fijas: [...d.fijas, f].sort((a, b) => a.dia - b.dia || a.hora.localeCompare(b.hora)) } : d))
                  }
                  onFilas={(filas) => guardarBorrador(filas, datos.fijas, lunes, usuarioId)}
                  onGuardada={() => {
                    borrarBorrador(lunes, usuarioId)
                    void recargar()
                  }}
                />
              </>
          ) : cambiando ? (
            <EditorSemana
              key={lunes}
              lunes={lunes}
              nueva={false}
              filasIniciales={actual.salidas.filter((s) => s.semana_id === actual.id).map(filaDeSalida)}
              {...listas}
              onGuardada={() => void recargar()}
              onCancelar={() => setCambiando(false)}
            />
          ) : (
            <PlanillaArmada
              key={lunes}
              lunes={lunes}
              salidas={actual.salidas}
              grupos={datos.grupos}
              onCambiar={() => setCambiando(true)}
              onBorrar={async () => {
                await borrarSemana(auth.client, actual.id!)
                await recargar()
              }}
            />
          )}
        </>
      )}
    </>
  )
}

function PlanillaArmada({
  lunes,
  salidas,
  grupos,
  onCambiar,
  onBorrar,
}: {
  lunes: string
  salidas: Salida[]
  grupos: Grupo[]
  onCambiar: () => void
  onBorrar: () => Promise<void>
}) {
  const [grupoId, setGrupoId] = useState<number | null>(null)
  const [borrando, setBorrando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [impresion, setImpresion] = useState('')

  const conFalta = salidas.map((s) => ({ s, falta: faltaEnSalida(s) })).filter((x) => x.falta.length > 0)
  const incompletas = conFalta.filter(({ s }) => s.semana_id != null)
  // Una salida suelta sin completar no frena la planilla de la semana: queda afuera y se avisa.
  const sueltas = conFalta.filter(({ s }) => s.semana_id == null)
  const grupo = grupos.find((g) => g.id === grupoId)
  const titulo = tituloPlanilla(lunes, grupo?.nombre)
  const filas = filasPlanilla(
    salidas.filter((s) => !sueltas.some((x) => x.s.id === s.id)),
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

  if (incompletas.length > 0)
    return (
      <div className="flex flex-col gap-3">
        <p role="alert" className="text-xl font-semibold">
          La planilla no se puede sacar todavía: hay salidas incompletas.
        </p>
        <ul className="list-disc pl-6 text-lg">
          {incompletas.map(({ s, falta }) => (
            <li key={s.id}>
              {DIAS[diaDe(s.fecha) - 1]} {horaCorta(s.hora)}, {s.conductor}: falta {falta.join(', ')}.
            </li>
          ))}
        </ul>
        <button type="button" onClick={onCambiar} className={`${botonPrincipal} self-start`}>
          Cambiar la semana
        </button>
      </div>
    )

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
        <p className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-lg text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          No {sueltas.length === 1 ? 'aparece 1 salida suelta que está incompleta' : `aparecen ${sueltas.length} salidas sueltas que están incompletas`}.{' '}
          <Link to="/salidas" className="underline">
            Ver en Salidas
          </Link>
        </p>
      )}
      <TablaPlanilla titulo={titulo} filas={filas} />
      {impresion && (
        <img
          src={impresion}
          alt=""
          className="hoja-impresion"
          onLoad={() => {
            window.print()
            setImpresion('')
          }}
        />
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onCambiar} className={boton}>
          Cambiar la semana
        </button>
        {borrando ? (
          <>
            <span className="text-lg">¿Borrar la semana con sus {salidas.filter((s) => s.semana_id != null).length} salidas?</span>
            <button type="button" disabled={ocupado} className={botonPeligro} onClick={() => void hacer(onBorrar, 'No se pudo borrar la semana.')}>
              Sí, borrar
            </button>
            <button type="button" className={boton} onClick={() => setBorrando(false)}>
              No
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setBorrando(true)} className={boton}>
            Borrar la semana
          </button>
        )}
      </div>
    </>
  )
}
