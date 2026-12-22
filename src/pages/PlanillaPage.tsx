import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { EditorSemana } from '../planilla/EditorSemana'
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
  guardarBorrador,
  lunesDe,
  primerLunes,
  rangoSemana,
  sumarDias,
  type SalidaFija,
} from '../planilla/planilla'
import { VistaPlanilla } from '../planilla/VistaPlanilla'
import { boton, botonPeligro, botonPrincipal, campo, clasePestana, pestanas } from '../salidas/estilos'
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
  const primero = primerLunes(hoyLocal())
  const vieja = lunes < primero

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
    if (vieja) return
    let vigente = true
    traerSemana()
      .then((s) => vigente && setSemana(s))
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [traerSemana, vieja])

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

  if (vieja) return <Navigate to={`/reportes?ver=planillas&semana=${lunes}`} replace />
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
      <div role="tablist" aria-label="Qué ver" className={pestanas}>
        {(['planilla', 'horarios'] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={pestana === p} onClick={() => setPestana(p)} className={clasePestana(pestana === p)}>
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
            <button type="button" disabled={lunes <= primero} onClick={() => irA(sumarDias(lunes, -7))} className={boton} aria-label="Semana anterior">
              ←
            </button>
            <h2 className="order-first w-full font-titulo text-2xl leading-tight font-medium tracking-tight sm:order-none sm:w-auto">Semana del {rangoSemana(lunes)}</h2>
            <button type="button" onClick={() => irA(sumarDias(lunes, 7))} className={boton} aria-label="Semana siguiente">
              →
            </button>
            <label className="flex items-center gap-2 text-lg">
              <span className="sr-only">Ir a la semana de esta fecha</span>
              <input type="date" value={lunes} min={primero} onChange={(e) => e.target.value >= primero && irA(e.target.value)} className={campo} />
            </label>
            <Link to="/reportes?ver=planillas" className="inline-flex min-h-11 items-center px-2 text-base underline">
              Ver las anteriores
            </Link>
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
  const [borrando, setBorrando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  const incompletas = salidas.filter((s) => s.semana_id != null).map((s) => ({ s, falta: faltaEnSalida(s) })).filter((x) => x.falta.length > 0)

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

  if (incompletas.length > 0)
    return (
      <div className="flex flex-col gap-3">
        <p role="alert" className="font-titulo text-2xl leading-tight font-medium tracking-tight">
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
      <VistaPlanilla lunes={lunes} salidas={salidas} grupos={grupos} />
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
      {error && (
        <p role="alert" className="mt-3 text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </>
  )
}
