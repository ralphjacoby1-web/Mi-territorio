import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { Dialogo } from '../Dialogo'
import { Icono } from '../Iconos'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { Lista, Renglon, RenglonAccion } from '../Piezas'
import { EditorSemana } from '../planilla/EditorSemana'
import { HorariosFijos } from '../planilla/HorariosFijos'
import {
  borrarBorrador,
  borrarSemana,
  cargarFijas,
  cargarSemana,
  DIAS,
  diaDe,
  decirFalta,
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
import { boton, botonPeligro, botonGrande, clasePestana, pestanas } from '../salidas/estilos'
import {
  cargarConductores,
  cargarGrupos,
  cargarLugares,
  cargarPersonales,
  cargarSalidas,
  horaSinCero,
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
      <p role="alert" className="text-xl text-peligro">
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
  const estaSemana = lunesDe(hoyLocal())
  const cual = lunes === estaSemana ? 'Esta semana' : lunes === sumarDias(estaSemana, 7) ? 'La semana que viene' : lunes === sumarDias(estaSemana, -7) ? 'La semana pasada' : ''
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
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 grow items-center gap-2">
              <h2 className="min-w-0 flex-1 px-1 titulo-parte">
                <span className="sr-only">Semana del </span>
                {rangoSemana(lunes)}
                {cual && <span className="block text-base font-medium tracking-normal text-suave">{cual}</span>}
              </h2>
              <button type="button" disabled={lunes <= primero} onClick={() => irA(sumarDias(lunes, -7))} className="redondo-gris disabled:opacity-40" aria-label="Semana anterior">
                <Icono de="antes" className="size-5" grosor={2.6} />
              </button>
              <button type="button" onClick={() => irA(sumarDias(lunes, 7))} className="redondo-gris" aria-label="Semana siguiente">
                <Icono de="sigue" className="size-5" grosor={2.6} />
              </button>
            </div>
            <div className="flex grow items-center justify-between gap-2 compu:grow-0">
              <label>
                <span className="sr-only">Ir a la semana de esta fecha</span>
                <input type="date" value={lunes} min={primero} onChange={(e) => e.target.value >= primero && irA(e.target.value)} className="min-h-11 rounded-[14px] bg-relieve px-3 text-base font-semibold" />
              </label>
              <Link to="/reportes?ver=planillas" className="inline-flex min-h-11 items-center px-2 text-base font-semibold whitespace-nowrap text-enlace">
                Ver las anteriores
              </Link>
            </div>
          </div>
          {!actual ? (
            <p role="status" className="px-1 text-lg">
              Cargando la semana…
            </p>
          ) : actual.id == null ? (
              <>
                <p className="mb-4 px-1 text-lg text-suave">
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
        <p role="alert" className="px-1 text-lg">
          La planilla no se puede sacar todavía: hay salidas incompletas.
        </p>
        <button type="button" onClick={onCambiar} className={`${botonGrande} compu:max-w-xs`}>
          Cambiar la semana
        </button>
        <Lista>
          {incompletas.map(({ s, falta }) => (
            <Renglon
              key={s.id}
              icono="reloj"
              color="naranja"
              titulo={`${DIAS[diaDe(s.fecha) - 1]} a las ${horaSinCero(s.hora)}`}
              detalle={`${s.conductor}: ${decirFalta(falta)}`}
            />
          ))}
        </Lista>
      </div>
    )

  return (
    <>
      <VistaPlanilla lunes={lunes} salidas={salidas} grupos={grupos} />
      <Lista className="mt-4 max-w-md">
        <RenglonAccion icono="lapiz" onClick={onCambiar}>
          Cambiar la semana
        </RenglonAccion>
        <RenglonAccion icono="borrar" peligro onClick={() => setBorrando(true)}>
          Borrar la semana
        </RenglonAccion>
      </Lista>
      {borrando && (
        <Dialogo titulo="¿Borrar la semana?" confirmar ancho="chico" onCerrar={() => setBorrando(false)}>
          <p className="mb-5 text-lg">Se borran sus {salidas.filter((s) => s.semana_id != null).length} salidas. No se puede deshacer.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={ocupado} className={`${botonPeligro} flex-1`} onClick={() => void hacer(onBorrar, 'No se pudo borrar la semana.')}>
              Sí, borrar
            </button>
            <button type="button" className={boton} onClick={() => setBorrando(false)}>
              No
            </button>
          </div>
        </Dialogo>
      )}
      {error && (
        <p role="alert" className="mt-3 text-lg text-peligro">
          {error}
        </p>
      )}
    </>
  )
}
