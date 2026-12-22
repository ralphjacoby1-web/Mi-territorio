import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { EnlaceAvance } from '../avance/EnlaceAvance'
import { Dialogo } from '../Dialogo'
import { CerrarSalida } from '../historial/CerrarSalida'
import { DIAS_MISMA_FRANJA, sePuedeCerrar } from '../historial/historial'
import { Icono } from '../Iconos'
import { useResaltar } from '../mapa/contexto'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { Accion, Lista, Mensaje, Renglon, RenglonAccion } from '../Piezas'
import { lunesDe, primerLunes, sumarDias } from '../planilla/planilla'
import { boton, botonGrande, botonPeligro, clasePestana, grupoPestanas } from '../salidas/estilos'
import { FormularioSalida } from '../salidas/FormularioSalida'
import {
  borrarSalida,
  cargarConductores,
  cargarGrupos,
  cargarLugares,
  cargarPersonales,
  cargarSalidas,
  diaCorto,
  diaYMes,
  dondeEs,
  fechaCorta,
  fechaDeSalida,
  horaSinCero,
  hoyLocal,
  textoDeError,
  type Grupo,
  type Lugar,
  type Persona,
  type Salida,
  type TerritorioPersonal,
} from '../salidas/salidas'
import { RenglonSalida, TarjetaSalida } from '../salidas/TarjetaSalida'
import { TerritoriosPersonales } from '../salidas/TerritoriosPersonales'

type Datos = {
  territorios: Territorio[]
  salidas: Salida[]
  lugares: Lugar[]
  grupos: Grupo[]
  conductores: Persona[]
  personales: TerritorioPersonal[]
}

const VER = [
  { id: 'semana', nombre: 'Esta semana' },
  { id: 'vienen', nombre: 'Próximas' },
  { id: 'personales', nombre: 'Personales' },
] as const
type Ver = (typeof VER)[number]['id']

/** De a cuántas se muestran las que ya pasaron. */
const DE_A = 30

/** Pantalla del encargado: armar las salidas y entregar territorios personales. */
export function SalidasPage() {
  const auth = useAuth()
  const [datos, setDatos] = useState<Datos | null>(null)
  const [error, setError] = useState(false)
  const [params, setParams] = useSearchParams()
  const ver: Ver = VER.find((v) => v.id === params.get('ver'))?.id ?? 'semana'
  /** La que está abierta. Sin tocar ninguna, la primera de hoy en adelante. */
  const [tocada, setTocada] = useState<number | null>(null)
  const [cambiando, setCambiando] = useState<Salida | null>(null)
  const [conAnteriores, setConAnteriores] = useState(false)
  const [cuantas, setCuantas] = useState(DE_A)
  const [verSinCerrar, setVerSinCerrar] = useState(false)
  const [borrando, setBorrando] = useState<Salida | null>(null)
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
    ])
      .then(([territorios, salidas, lugares, grupos, conductores, personales]) => {
        if (vigente) setDatos({ territorios, salidas, lugares, grupos, conductores, personales })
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

  const hoy = hoyLocal()
  const lunes = lunesDe(hoy)
  const todas = datos?.salidas ?? []
  const siguen = todas.filter((s) => s.fecha >= hoy)
  const visibles = siguen.filter((s) => (ver === 'vienen' ? lunesDe(s.fecha) > lunes : ver === 'semana' && lunesDe(s.fecha) === lunes))
  const sinCerrar = todas.filter((s) => s.fecha < hoy && s.fecha >= desdeReciente() && sePuedeCerrar(s))
  const abierta = todas.find((s) => s.id === tocada) ?? (ver === 'semana' ? (visibles.find((s) => !s.cerrada) ?? visibles[0]) : undefined)

  // En la compu se ven en el mapa de atrás.
  useResaltar(
    datos && ver !== 'personales'
      ? {
          elegidos: abierta?.territorios.map((t) => t.numero) ?? [],
          otros: visibles.filter((s) => s !== abierta).flatMap((s) => s.territorios.map((t) => t.numero)),
          lugar: abierta?.lugar,
        }
      : null,
  )

  if (error)
    return (
      <Mensaje ok={false}>No se pudieron cargar las salidas. Revisá la conexión y volvé a entrar.</Mensaje>
    )
  if (!datos)
    return (
      <p role="status" className="px-1 text-lg">
        Cargando salidas…
      </p>
    )

  function abrir(id: number | null) {
    setTocada(id)
    setMensaje(null)
  }

  /** Las salidas de a renglones, con la que está abierta como tarjeta. */
  function lista(salidas: Salida[], detalle: (s: Salida) => string) {
    const corte = salidas.findIndex((s) => s === abierta)
    const renglones = (unas: Salida[]) =>
      unas.length > 0 && (
        <Lista>
          {unas.map((s) => (
            <RenglonSalida key={s.id} salida={s} detalle={detalle(s)} onAbrir={() => abrir(s.id)} />
          ))}
        </Lista>
      )
    if (corte < 0 || !abierta) return renglones(salidas)
    return (
      <div className="flex flex-col gap-2.5">
        {renglones(salidas.slice(0, corte))}
        <TarjetaSalida salida={abierta} titulo={`${horaSinCero(abierta.hora)}, ${abierta.conductor || 'sin conductor'}`}>
          <CerrarSalida salida={abierta} principal onCambio={() => recargarSalidas()} />
          <EnlaceAvance salida={abierta} />
          {abierta.semana_id != null ? (
            <Accion
              icono={abierta.fecha < primerLunes(hoy) ? 'planilla' : 'lapiz'}
              to={`/planilla?semana=${abierta.fecha}`}
              aria-label={abierta.fecha < primerLunes(hoy) ? 'Ver la planilla' : 'Cambiar en la planilla'}
            >
              {abierta.fecha < primerLunes(hoy) ? 'Planilla' : 'Cambiar'}
            </Accion>
          ) : abierta.cerrada ? null : (
            <>
              <Accion
                icono="lapiz"
                onClick={() => {
                  setMensaje(null)
                  setCambiando(abierta)
                }}
              >
                Cambiar
              </Accion>
              <Accion icono="borrar" peligro onClick={() => setBorrando(abierta)}>
                Borrar
              </Accion>
            </>
          )}
        </TarjetaSalida>
        {renglones(salidas.slice(corte + 1))}
      </div>
    )
  }

  const conDia = (s: Salida) => `${diaCorto(s.fecha)}, ${dondeEs(s)}`
  const deHoy = visibles.filter((s) => s.fecha === hoy)
  const despues = visibles.filter((s) => s.fecha > hoy)
  const dias = [...new Set(visibles.map((s) => s.fecha))]
  const pasadas = conAnteriores ? todas.filter((s) => s.fecha < hoy && !sinCerrar.includes(s)).sort((a, b) => `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`)) : []
  const porArmar = semanaPorArmar(todas)

  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="Qué ver" className={grupoPestanas}>
        {VER.map(({ id, nombre }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={ver === id}
            onClick={() => {
              abrir(null)
              setParams(id === 'semana' ? {} : { ver: id }, { replace: true })
            }}
            className={clasePestana(ver === id)}
          >
            {nombre}
          </button>
        ))}
      </div>

      {mensaje && (
        <Mensaje ok={mensaje.ok} className="">
          {mensaje.texto}
        </Mensaje>
      )}

      {ver === 'personales' && (
        <TerritoriosPersonales
          territorios={datos.territorios}
          personales={datos.personales}
          sugeridos={datos.conductores.map((c) => c.nombre)}
          inicial={Number(params.get('territorio')) || null}
          onCambio={recargarPersonales}
        />
      )}

      {ver !== 'personales' && (
        <>
          {ver === 'semana' && sinCerrar.length > 0 && (
            <section aria-label="Falta cerrar">
              <Lista>
                <Renglon
                  icono="reloj"
                  color="naranja"
                  titulo={`Falta cerrar ${sinCerrar.length} ${sinCerrar.length === 1 ? 'salida' : 'salidas'}`}
                  detalle="De las últimas dos semanas"
                  abierto={verSinCerrar}
                  onClick={() => setVerSinCerrar((v) => !v)}
                />
              </Lista>
              {verSinCerrar && (
                <>
                  <p className="my-2.5 px-1 text-base text-suave">Mientras no se cierran, cuentan como trabajadas con todos sus territorios.</p>
                  {lista(sinCerrar, conDia)}
                </>
              )}
            </section>
          )}
          {visibles.length === 0 && (
            <p className="px-1 text-lg text-suave">{ver === 'semana' ? 'No quedan salidas esta semana.' : 'Todavía no hay salidas armadas para las semanas que vienen.'}</p>
          )}
          {ver === 'semana' && deHoy.length > 0 && (
            <section aria-label={fechaDeSalida(hoy)}>
              <h2 className="mb-2 px-1 titulo-parte">Hoy</h2>
              {lista(deHoy, dondeEs)}
            </section>
          )}
          {ver === 'semana' && despues.length > 0 && (
            <section aria-label="Después">
              <h2 className="mb-2 px-1 titulo-parte">Después</h2>
              {lista(despues, conDia)}
            </section>
          )}
          {ver === 'vienen' &&
            dias.map((fecha) => (
              <section key={fecha} aria-label={fechaDeSalida(fecha)}>
                <h2 className="mb-2 px-1 titulo-parte">{fechaDeSalida(fecha)}</h2>
                {lista(
                  visibles.filter((s) => s.fecha === fecha),
                  dondeEs,
                )}
              </section>
            ))}
          <Link to={`/planilla?semana=${porArmar}`} className={botonGrande}>
            <Icono de="mas" className="size-5" grosor={2.8} />
            Armar la semana del {diaYMes(porArmar)}
          </Link>
          {ver === 'semana' && !conAnteriores && (
            <Lista>
              <RenglonAccion
                icono="reloj"
                onClick={() => {
                  setConAnteriores(true)
                  void recargarSalidas(true)
                }}
              >
                Ver las que ya pasaron
              </RenglonAccion>
            </Lista>
          )}
          {ver === 'semana' && pasadas.length > 0 && (
            <section aria-label="Ya pasaron">
              <h2 className="mb-2 px-1 titulo-parte">Ya pasaron</h2>
              {lista(pasadas.slice(0, cuantas), (s) => `${fechaCorta(s.fecha)}, ${dondeEs(s)}`)}
              {pasadas.length > cuantas && (
                <button type="button" onClick={() => setCuantas((n) => n + DE_A)} className={`${boton} mt-2.5 w-full`}>
                  Ver más
                </button>
              )}
            </section>
          )}
        </>
      )}

      {cambiando && (
        <Dialogo titulo="Cambiar la salida" ancho="grande" onCerrar={() => setCambiando(null)}>
          <FormularioSalida
            salida={cambiando}
            territorios={datos.territorios}
            lugares={datos.lugares}
            grupos={datos.grupos}
            conductores={datos.conductores}
            otras={datos.salidas}
            personales={datos.personales}
            onLugarNuevo={(l) => setDatos((d) => (d ? { ...d, lugares: [...d.lugares, l].sort((a, b) => a.nombre.localeCompare(b.nombre)) } : d))}
            onGrupoNuevo={(g) => setDatos((d) => (d ? { ...d, grupos: [...d.grupos, g].sort((a, b) => a.nombre.localeCompare(b.nombre)) } : d))}
            onCancelar={() => setCambiando(null)}
            onGuardada={() => {
              void recargarSalidas().then(() => {
                setCambiando(null)
                setMensaje({ ok: true, texto: 'Se guardaron los cambios.' })
              })
            }}
          />
        </Dialogo>
      )}
      {borrando && (
        <Dialogo titulo="¿Borrar esta salida?" confirmar ancho="chico" onCerrar={() => setBorrando(null)}>
          <p className="mb-5 text-lg">
            {fechaDeSalida(borrando.fecha)}, {horaSinCero(borrando.hora)}
            {borrando.conductor ? `, con ${borrando.conductor}` : ''}. No se puede deshacer.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${botonPeligro} flex-1`} onClick={() => void borrar(borrando.id)}>
              Sí, borrar
            </button>
            <button type="button" className={boton} onClick={() => setBorrando(null)}>
              No
            </button>
          </div>
        </Dialogo>
      )}
    </div>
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
