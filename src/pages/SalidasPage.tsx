import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { EnlaceAvance } from '../avance/EnlaceAvance'
import { CerrarSalida } from '../historial/CerrarSalida'
import { DIAS_MISMA_FRANJA, sePuedeCerrar } from '../historial/historial'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { FormularioSalida } from '../salidas/FormularioSalida'
import { TarjetaSalida } from '../salidas/TarjetaSalida'
import { TerritoriosPersonales } from '../salidas/TerritoriosPersonales'
import {
  borrarSalida,
  cargarConductores,
  cargarGrupos,
  cargarLugares,
  cargarPersonales,
  cargarPublicadores,
  cargarSalidas,
  fechaDeSalida,
  horaCorta,
  hoyLocal,
  textoDeError,
  type Grupo,
  type Lugar,
  type Persona,
  type Publicador,
  type Salida,
  type TerritorioPersonal,
} from '../salidas/salidas'
import { lunesDe, primerLunes, sumarDias } from '../planilla/planilla'
import { boton, botonPeligro, botonPrincipal, clasePestana, pestanas } from '../salidas/estilos'

type Datos = {
  territorios: Territorio[]
  salidas: Salida[]
  lugares: Lugar[]
  grupos: Grupo[]
  conductores: Persona[]
  personales: TerritorioPersonal[]
  publicadores: Publicador[]
}

type Vista = { tipo: 'lista' } | { tipo: 'formulario'; salida: Salida | null }

/** Pantalla del encargado: armar las salidas y entregar territorios personales. */
export function SalidasPage() {
  const auth = useAuth()
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState(false)
  const [pestana, setPestana] = useState<'salidas' | 'personales'>('salidas')
  const [vista, setVista] = useState<Vista>({ tipo: 'lista' })
  const [conAnteriores, setConAnteriores] = useState(false)
  const [borrando, setBorrando] = useState<number | null>(null)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)

  useEffect(() => {
    let vigente = true
    Promise.all([
      cargarTerritorios(auth.client),
      cargarSalidas(auth.client, { desde: desdeReciente() }),
      cargarLugares(auth.client),
      cargarGrupos(auth.client),
      cargarConductores(auth.client),
      cargarPersonales(auth.client),
      cargarPublicadores(auth.client),
    ])
      .then(([territorios, salidas, lugares, grupos, conductores, personales, publicadores]) => {
        if (vigente) setDatos({ territorios, salidas, lugares, grupos, conductores, personales, publicadores })
      })
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [auth.client])

  const recargarSalidas = useCallback(
    async (anteriores = conAnteriores) => {
      const salidas = await cargarSalidas(auth.client, { desde: anteriores ? null : desdeReciente() })
      setDatos((d) => (d ? { ...d, salidas } : d))
    },
    [auth.client, conAnteriores],
  )

  const recargarPersonales = useCallback(async () => {
    const personales = await cargarPersonales(auth.client)
    setDatos((d) => (d ? { ...d, personales } : d))
  }, [auth.client])

  async function borrar(id: number) {
    try {
      await borrarSalida(auth.client, id)
      setDatos((d) => (d ? { ...d, salidas: d.salidas.filter((s) => s.id !== id) } : d))
      setMensaje({ ok: true, texto: 'Se borró la salida.' })
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err, 'No se pudo borrar la salida.') })
    } finally {
      setBorrando(null)
    }
  }

  if (error)
    return (
      <p role="alert" className="text-xl text-red-700 dark:text-red-400">
        No se pudieron cargar las salidas. Revisá la conexión y volvé a entrar.
      </p>
    )
  if (!datos)
    return (
      <p role="status" className="text-xl">
        Cargando salidas…
      </p>
    )

  const porFecha = new Map<string, Salida[]>()
  const visibles = conAnteriores ? datos.salidas : datos.salidas.filter((s) => s.fecha >= hoyLocal())
  const sinCerrar = conAnteriores ? [] : datos.salidas.filter((s) => s.fecha < hoyLocal() && sePuedeCerrar(s))
  for (const s of visibles) porFecha.set(s.fecha, [...(porFecha.get(s.fecha) ?? []), s])

  return (
    <>
      <div role="tablist" aria-label="Qué ver" className={pestanas}>
        <button
          type="button"
          role="tab"
          aria-selected={pestana === 'salidas'}
          onClick={() => setPestana('salidas')}
          className={clasePestana(pestana === 'salidas')}
        >
          Salidas
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={pestana === 'personales'}
          onClick={() => setPestana('personales')}
          className={clasePestana(pestana === 'personales')}
        >
          Territorios personales
        </button>
      </div>

      {pestana === 'personales' && (
        <TerritoriosPersonales
          territorios={datos.territorios}
          personales={datos.personales}
          publicadores={datos.publicadores}
          onCambio={recargarPersonales}
          onPublicadorNuevo={(p) => setDatos((d) => (d ? { ...d, publicadores: [...d.publicadores, p].sort((a, b) => a.nombre.localeCompare(b.nombre)) } : d))}
        />
      )}

      {vista.tipo === 'formulario' && (
        <Dialogo titulo={vista.salida ? 'Cambiar la salida' : 'Nueva salida'} ancho="grande" onCerrar={() => setVista({ tipo: 'lista' })}>
          <FormularioSalida
            salida={vista.salida}
            fechaInicial={hoyLocal()}
            territorios={datos.territorios}
            lugares={datos.lugares}
            grupos={datos.grupos}
            conductores={datos.conductores}
            otras={datos.salidas}
            personales={datos.personales}
            onLugarNuevo={(l) => setDatos((d) => (d ? { ...d, lugares: [...d.lugares, l].sort((a, b) => a.nombre.localeCompare(b.nombre)) } : d))}
            onGrupoNuevo={(g) => setDatos((d) => (d ? { ...d, grupos: [...d.grupos, g].sort((a, b) => a.nombre.localeCompare(b.nombre)) } : d))}
            onCancelar={() => setVista({ tipo: 'lista' })}
            onGuardada={() => {
              const eraNueva = vista.salida == null
              void recargarSalidas().then(() => {
                setVista({ tipo: 'lista' })
                setMensaje({ ok: true, texto: eraNueva ? 'Se creó la salida.' : 'Se guardaron los cambios.' })
              })
            }}
          />
        </Dialogo>
      )}

      {pestana === 'salidas' && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-4">
            <Link to={`/planilla?semana=${semanaPorArmar(datos.salidas)}`} className={`${botonPrincipal} inline-flex items-center`}>
              Agregar salidas de la semana
            </Link>
            <button
              type="button"
              className={boton}
              onClick={() => {
                setMensaje(null)
                setVista({ tipo: 'formulario', salida: null })
              }}
            >
              Una salida suelta
            </button>
            <label className="flex items-center gap-2 text-lg">
              <input
                type="checkbox"
                className="size-5"
                checked={conAnteriores}
                onChange={(e) => {
                  setConAnteriores(e.target.checked)
                  void recargarSalidas(e.target.checked)
                }}
              />
              Ver también las que ya pasaron
            </label>
          </div>
          {mensaje && (
            <p
              role={mensaje.ok ? 'status' : 'alert'}
              className={`mb-3 text-lg ${mensaje.ok ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}
            >
              {mensaje.texto}
            </p>
          )}
          {visibles.length === 0 && <p className="text-xl">No hay salidas armadas. Tocá "Agregar salidas de la semana" para empezar.</p>}
          {sinCerrar.length > 0 && (
            <details className="mb-6 rounded-2xl border border-control p-4">
              <summary className="cursor-pointer text-xl font-semibold">
                Falta cerrar {sinCerrar.length} {sinCerrar.length === 1 ? 'salida' : 'salidas'} de las últimas dos semanas
              </summary>
              <p className="my-2 text-base text-suave">Mientras no se cierran, cuentan como trabajadas con todos sus territorios.</p>
              <div className="grid gap-3 md:grid-cols-2">
                {sinCerrar.map((s) => (
                  <div key={s.id}>
                    <p className="mb-1 text-lg font-semibold">{fechaDeSalida(s.fecha)}</p>
                    <TarjetaSalida salida={s}>
                      <EnlaceAvance salida={s}>Ver las cuadras</EnlaceAvance>
                      <CerrarSalida salida={s} onCambio={() => recargarSalidas()} />
                    </TarjetaSalida>
                  </div>
                ))}
              </div>
            </details>
          )}
          <div className="flex flex-col gap-6">
            {[...porFecha].map(([fecha, salidas]) => (
              <section key={fecha} aria-label={fechaDeSalida(fecha)}>
                <h2 className="mb-2 text-xl font-semibold">{fechaDeSalida(fecha)}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {salidas.map((s) => (
                    <TarjetaSalida key={s.id} salida={s}>
                      <EnlaceAvance salida={s}>Ver las cuadras</EnlaceAvance>
                      <CerrarSalida salida={s} onCambio={() => recargarSalidas()} />
                      <div className="mt-3 flex flex-wrap gap-2">
                        {s.semana_id != null ? (
                          <Link to={`/planilla?semana=${s.fecha}`} className={`${boton} inline-flex items-center`}>
                            {s.fecha < primerLunes(hoyLocal()) ? 'Ver la planilla' : 'Cambiar en la planilla'}
                          </Link>
                        ) : s.cerrada ? null : (
                          <>
                            <button
                              type="button"
                              className={boton}
                              onClick={() => {
                                setMensaje(null)
                                setVista({ tipo: 'formulario', salida: s })
                              }}
                            >
                              Cambiar
                            </button>
                            <button type="button" className={boton} onClick={() => setBorrando(s.id)}>
                              Borrar
                            </button>
                            {borrando === s.id && (
                              <Dialogo titulo="¿Borrar esta salida?" confirmar ancho="chico" onCerrar={() => setBorrando(null)}>
                                <p className="mb-5 text-lg">
                                  {fechaDeSalida(s.fecha)}, {horaCorta(s.hora)}
                                  {s.conductor ? `, con ${s.conductor}` : ''}. No se puede deshacer.
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  <button type="button" className={botonPeligro} onClick={() => void borrar(s.id)}>
                                    Sí, borrar
                                  </button>
                                  <button type="button" className={boton} onClick={() => setBorrando(null)}>
                                    No
                                  </button>
                                </div>
                              </Dialogo>
                            )}
                          </>
                        )}
                      </div>
                    </TarjetaSalida>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}

/** Se traen también las últimas dos semanas: hacen falta para el aviso de territorios recientes y para cerrarlas. */
function desdeReciente(): string {
  return sumarDias(hoyLocal(), -DIAS_MISMA_FRANJA)
}

/** El lunes de la primera semana, desde esta, que todavía no está armada. */
function semanaPorArmar(salidas: Salida[]): string {
  const armadas = new Set(salidas.filter((s) => s.semana_id != null).map((s) => lunesDe(s.fecha)))
  let lunes = lunesDe(hoyLocal())
  while (armadas.has(lunes)) lunes = sumarDias(lunes, 7)
  return lunes
}
