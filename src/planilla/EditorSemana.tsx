import { useEffect, useMemo, useRef, useState } from 'react'
import { Circulo } from '../Piezas'
import { useAuth } from '../auth/auth-context'
import { cargarCalles, type Calles } from '../calles/calles'
import { ConfirmarRecientes } from '../historial/AvisoRecientes'
import { DIAS_MISMA_FRANJA, franjaDe, recientesDe, textoReciente, usosDe, type Uso } from '../historial/historial'
import { useResaltar } from '../mapa/contexto'
import type { Territorio } from '../mapa/territorios'
import { boton, botonPrincipal } from '../salidas/estilos'
import {
  cargarSalidas,
  guardarLugar,
  horaSinCero,
  iniciales,
  personalesAbiertos,
  textoDeError,
  type Grupo,
  type Lugar,
  type Persona,
  type Salida,
  type TerritorioPersonal,
} from '../salidas/salidas'
import { AgregarHorario } from './AgregarHorario'
import { EditorFila } from './EditorFila'
import { ElegirConductor } from './ElegirConductor'
import { DIAS, decirFalta, diaDe, faltaEnFila, filaDeFija, guardarFija, guardarSemana, quienes, sumarDias, type DatosFija, type FilaSemana, type Propuesto, type SalidaFija } from './planilla'
import { lugarPara, proponerSemana, resumirSemana, sinLoPropuesto } from './proponer'

/** Hasta cuántos días atrás se mira quién tuvo cada horario. */
const DIAS_ATRAS = 28

type Props = {
  lunes: string
  /** true si la semana todavía no existe. */
  nueva: boolean
  filasIniciales: FilaSemana[]
  territorios: Territorio[]
  lugares: Lugar[]
  grupos: Grupo[]
  conductores: Persona[]
  personales: TerritorioPersonal[]
  onFilas?: (filas: FilaSemana[]) => void
  /** Se agregó un horario fijo desde acá. */
  onFijaNueva?: (f: SalidaFija) => void
  onLugarNuevo: (l: Lugar) => void
  onGrupoNuevo: (g: Grupo) => void
  onGuardada: () => void
  onCancelar?: () => void
}

/**
 * La semana entera en una pantalla. Una semana nueva ya viene armada: la app propone los territorios, el lugar y el
 * conductor de cada salida, y acá se completa o se cambia lo que haga falta. Se guardan todas juntas.
 */
export function EditorSemana({
  lunes,
  nueva,
  filasIniciales,
  territorios,
  lugares,
  grupos,
  conductores,
  personales,
  onFilas,
  onFijaNueva,
  onLugarNuevo,
  onGrupoNuevo,
  onGuardada,
  onCancelar,
}: Props) {
  const auth = useAuth()
  /** Todas las de la semana, también las que se sacaron: hasta guardar se pueden volver a poner. */
  const [todas, setTodas] = useState(filasIniciales)
  const filas = useMemo(() => todas.filter((f) => !f.sacada), [todas])
  /** La salida abierta, por su clave, o un día entero ("dia-3"). */
  const [mirando, setMirando] = useState('')
  const [sinConductor, setSinConductor] = useState('')
  /** Cambia con cada propuesta, para que lo que está abierto se vuelva a dibujar. */
  const [vuelta, setVuelta] = useState(0)
  const [yaPropuestos, setYaPropuestos] = useState<ReadonlySet<number>>(new Set())
  const [calles, setCalles] = useState<Calles | null>(null)
  const [cercanas, setCercanas] = useState<Salida[] | null>(null)
  const [sinCercanas, setSinCercanas] = useState(false)
  /** Los avisos que se están por confirmar; si cambian, se vuelve a preguntar. */
  const [preguntando, setPreguntando] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const laAbierta = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (mirando) laAbierta.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [mirando])

  /** Completa lo que falta con lo que conviene. */
  function proponer(a: FilaSemana[], salidas: Salida[], conCalles: Calles | null, evitar?: ReadonlySet<number>): FilaSemana[] {
    const usos = usosDe(salidas.filter((s) => !todas.some((f) => f.salidaId === s.id)))
    return proponerSemana(a, { territorios, lugares, calles: conCalles, conductores, cercanas: salidas, usos, bloqueados: new Set(personalesAbiertos(personales).keys()) }, evitar)
  }
  const alLlegar = useRef(proponer)
  useEffect(() => {
    alLlegar.current = proponer
  })

  useEffect(() => {
    // Las salidas de alrededor: para saber quién tuvo cada horario y si un territorio se trabajó hace poco.
    let vigente = true
    Promise.all([
      cargarSalidas(auth.client, { desde: sumarDias(lunes, -DIAS_ATRAS), hasta: sumarDias(lunes, 5 + DIAS_MISMA_FRANJA) }).catch(() => null),
      // Sin las calles no hay esquinas recomendadas, pero la semana se arma igual.
      cargarCalles().catch(() => null),
    ]).then(([salidas, lasCalles]) => {
      if (!vigente) return
      setSinCercanas(salidas == null)
      setCercanas(salidas ?? [])
      setCalles(lasCalles)
      // Una semana nueva arranca armada, si no se había empezado a completar.
      if (nueva) setTodas((t) => (t.every(estaVacia) ? conCambios(t, alLlegar.current(t.filter((f) => !f.sacada), salidas ?? [], lasCalles)) : t))
    })
    return () => {
      vigente = false
    }
  }, [auth.client, lunes, nueva])

  function poner(cambiadas: FilaSemana[]) {
    const nuevas = conCambios(todas, cambiadas)
    setTodas(nuevas)
    onFilas?.(nuevas)
  }
  function sacar(f: FilaSemana, sacada: boolean) {
    poner([{ ...f, sacada }])
    setMirando('')
  }
  function cambiar(clave: string, cambio: Partial<FilaSemana>) {
    poner(
      filas.map((f) => {
        if (f.clave !== clave) return f
        // Lo que se cambia a mano ya no se vuelve a proponer.
        const cambiada = { ...f, ...cambio, propuesto: f.propuesto?.filter((p) => !(p in cambio)) }
        if ('lugarId' in cambio) return { ...cambiada, lugarNuevo: undefined }
        // Con otros territorios conviene juntarse en otro lado, si el lugar no lo había elegido nadie.
        return cambio.territorios && tiene(f, 'lugarId') ? { ...cambiada, ...lugarPara(cambio.territorios, { territorios, lugares, calles }) } : cambiada
      }),
    )
  }

  const territoriosPropuestos = filas.flatMap((f) => (tiene(f, 'territorios') ? f.territorios : []))
  const faltanTerritorios = filas.some((f) => !f.telefono && f.territorios.length === 0)
  function completar() {
    poner(proponer(filas, cercanas ?? [], calles))
    setVuelta(vuelta + 1)
  }
  function armarOtra() {
    const evitar = new Set([...yaPropuestos, ...territoriosPropuestos])
    const nuevas = proponer(sinLoPropuesto(filas), cercanas ?? [], calles, evitar)
    // Cuando ya pasaron todos, se vuelve a empezar.
    const repite = nuevas.some((f) => tiene(f, 'territorios') && f.territorios.some((n) => evitar.has(n)))
    setYaPropuestos(repite ? new Set() : evitar)
    poner(nuevas)
    setVuelta(vuelta + 1)
  }

  const numeroAId = useMemo(() => new Map(territorios.map((t) => [t.numero, t.id])), [territorios])
  const incompletas = filas.filter((f) => faltaEnFila(f).length > 0)
  const lista = filas.length > 0 && incompletas.length === 0

  const usosGuardados = useMemo(() => usosDe((cercanas ?? []).filter((s) => !todas.some((f) => f.salidaId === s.id))), [cercanas, todas])
  /** También el de alguien que ya no está en la lista, en una semana que se había guardado con esa persona. */
  const conductorDe = (id: string) => conductores.find((c) => c.id === id)?.nombre ?? cercanas?.find((s) => s.conductor_id === id)?.conductor
  /** Los usos que ve una salida: las guardadas de alrededor y las otras de esta semana. */
  function usosPara(clave: string): Uso[] {
    const deLaSemana = filas
      .filter((f) => f.clave !== clave && !f.telefono)
      .map((f) => ({ fecha: f.fecha, hora: f.hora, conductor: conductorDe(f.conductorId) ?? '', territorios: f.territorios }))
    return [...usosGuardados, ...deLaSemana]
  }
  const porConfirmar = filas.flatMap((f) => {
    if (f.telefono) return []
    // Lo que ya estaba así en la semana guardada no se vuelve a preguntar.
    const antes = f.salidaId == null ? undefined : filasIniciales.find((x) => x.clave === f.clave)
    const mismaFranja = antes != null && franjaDe(antes.hora) === franjaDe(f.hora)
    return recientesDe(f.territorios, f.fecha, f.hora, usosPara(f.clave))
      .filter((r) => !(mismaFranja && antes.territorios.includes(r.numero)))
      .map((r) => `${DIAS[diaDe(f.fecha) - 1]} ${f.hora}: ${textoReciente(r, f.fecha)}`)
  })

  /** Las esquinas que propuso la app pasan a ser lugares guardados; la misma esquina, una sola vez. */
  async function guardarEsquinas(): Promise<FilaSemana[]> {
    const guardadas = new Map<string, number>()
    for (const { lugarNuevo } of filas) {
      if (!lugarNuevo || guardadas.has(lugarNuevo.nombre)) continue
      const { nombre, lat, lng } = lugarNuevo
      const ya = lugares.find((l) => l.nombre.toLowerCase() === nombre.toLowerCase() && !l.direccion)
      const id = ya?.id ?? (await guardarLugar(auth.client, { id: null, nombre, direccion: '', lat, lng }))
      guardadas.set(nombre, id)
      if (!ya) onLugarNuevo({ id, nombre, direccion: null, lat, lng })
    }
    if (guardadas.size === 0) return filas
    const nuevas = filas.map((f) => (f.lugarNuevo ? { ...f, lugarId: guardadas.get(f.lugarNuevo.nombre)!, lugarNuevo: undefined } : f))
    poner(nuevas)
    return nuevas
  }

  async function guardar(confirmado = false) {
    setError('')
    if (porConfirmar.length > 0 && !confirmado) return setPreguntando(porConfirmar.join())
    setPreguntando('')
    setGuardando(true)
    try {
      await guardarSemana(auth.client, lunes, [...(await guardarEsquinas()), ...todas.filter((f) => f.sacada)], numeroAId)
      onGuardada()
    } catch (err) {
      setError(textoDeError(err))
      setGuardando(false)
    }
  }

  async function agregarHorario(h: DatosFija) {
    const id = await guardarFija(auth.client, h)
    const fija: SalidaFija = {
      id,
      dia: h.dia,
      hora: h.hora,
      toda_congregacion: h.toda,
      por_telefono: h.telefono,
      grupos: h.toda ? [] : grupos.filter((g) => h.grupos.includes(g.id)),
    }
    const fila = filaDeFija(fija, lunes)
    setTodas([...todas, fila].sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)))
    setMirando(fila.clave)
    onFijaNueva?.(fija)
  }

  function tocar(f: FilaSemana) {
    if (mirando === f.clave) return setMirando('')
    // Si solo falta el conductor, se elige directamente.
    if (faltaEnFila(f).join() === 'conductor') setSinConductor(f.clave)
    setMirando(f.clave)
  }

  const enMirada = filas.filter((f) => !f.telefono && (f.clave === mirando || `dia-${diaDe(f.fecha)}` === mirando))
  // En la compu se ven en el mapa de atrás.
  useResaltar({
    elegidos: enMirada.flatMap((f) => f.territorios),
    otros: filas.flatMap((f) => (f.telefono || enMirada.includes(f) ? [] : f.territorios)),
    lugar: enMirada.length === 1 ? (enMirada[0].lugarNuevo ? { id: 0, direccion: null, ...enMirada[0].lugarNuevo } : lugares.find((l) => l.id === enMirada[0].lugarId)) : null,
  })

  const eligiendo = filas.find((f) => f.clave === sinConductor)
  const { total, viejos, sinRegistro } = resumirSemana(filas, territorios)
  const estado = filas.length === 0 && todas.length > 0 ? 'Tiene que quedar al menos una salida.' : decirEstado(filas, incompletas)

  return (
    <div className="flex flex-col gap-3">
      {nueva && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-1">
          <p className="min-w-0 flex-1 basis-72 text-lg text-suave">
            {todas.length === 0
              ? 'Cargá los horarios de salida de cada día. Quedan para todas las semanas.'
              : cercanas == null
                ? 'Armando la semana…'
                : territoriosPropuestos.length > 0
                  ? decirPropuesta(total, viejos, sinRegistro)
                  : 'Tocá una salida para completarla. Cuando estén todas, se crea la semana.'}
          </p>
          {cercanas != null && (faltanTerritorios || territoriosPropuestos.length > 0) && (
            <button type="button" onClick={faltanTerritorios ? completar : armarOtra} className={boton}>
              {faltanTerritorios ? 'Completar lo que falta' : 'Armar otra'}
            </button>
          )}
        </div>
      )}

      <ol aria-label="Días de la semana" className="flex flex-col gap-2 compu:gap-1.5">
        {DIAS.map((nombre, i) => {
          const numero = i + 1
          const delDia = filas.filter((f) => diaDe(f.fecha) === numero)
          const sacadas = todas.filter((f) => f.sacada && diaDe(f.fecha) === numero)
          const abierta = delDia.find((f) => f.clave === mirando)
          const elDia = mirando === `dia-${numero}`
          const fecha = Number(sumarDias(lunes, i).slice(8))
          const tarjetas = (franja: string) => delDia.filter((f) => franjaDe(f.hora || '00:00') === franja).map((f) => <TarjetaSalida key={f.clave} fila={f} conductor={conductorDe(f.conductorId)} {...{ lugares, grupos }} abierta={f === abierta} onTocar={() => tocar(f)} />)
          return (
            <li key={numero} ref={abierta ? laAbierta : undefined} aria-label={`${nombre} ${fecha}`} className={`scroll-mb-[210px] rounded-3xl compu:scroll-mb-24 p-2 compu:p-1.5 ${elDia || abierta ? 'bg-relieve' : 'bg-tarjeta'}`}>
              <div className="flex flex-col gap-2 compu:flex-row compu:items-stretch">
                <div className="flex shrink-0 items-center justify-between gap-1 pl-2 compu:w-[124px]">
                  <button
                    type="button"
                    disabled={delDia.every((f) => f.telefono)}
                    aria-pressed={elDia}
                    aria-label={`Ver los territorios del ${nombre.toLowerCase()} en el mapa`}
                    onClick={() => setMirando(elDia ? '' : `dia-${numero}`)}
                    className="pointer-events-none flex items-baseline gap-2 text-left leading-tight compu:pointer-events-auto compu:block"
                  >
                    <span className="block text-base font-semibold text-suave">{nombre}</span>
                    <span className="block titulo-parte">{fecha}</span>
                  </button>
                  {nueva && <AgregarHorario dia={numero} grupos={grupos} onGrupoNuevo={onGrupoNuevo} onAgregar={agregarHorario} />}
                </div>
                {delDia.length === 0 && sacadas.length > 0 ? null : delDia.length === 0 ? (
                  <p className="flex min-h-11 items-center px-2 text-base text-suave">Sin salidas</p>
                ) : (
                  <div className="grid min-w-0 flex-1 gap-2 compu:grid-cols-[2fr_1fr]">
                    <div className="grid content-start gap-2 empty:hidden compu:grid-cols-[repeat(auto-fit,minmax(190px,1fr))] compu:empty:block">{tarjetas('mañana')}</div>
                    <div className="grid content-start gap-2 empty:hidden compu:empty:block">{tarjetas('tarde')}</div>
                  </div>
                )}
              </div>
              {sacadas.map((f) => (
                <div key={f.clave} className="mt-1 flex flex-wrap items-center justify-between gap-x-3 py-1 pl-2 text-base text-suave compu:ml-[132px]">
                  <span>
                    <span className="line-through">
                      {f.hora ? horaSinCero(f.hora) : 'Sin hora'}, {quienes(f, grupos)}
                    </span>{' '}
                    {f.salidaId == null ? 'No se hace esta semana.' : 'Se borra al guardar.'}
                  </span>
                  <button type="button" aria-label={`Volver a poner la salida del ${nombre.toLowerCase()} a las ${horaSinCero(f.hora)}`} onClick={() => sacar(f, false)} className="min-h-11 px-3 font-semibold text-enlace">
                    Volver a poner
                  </button>
                </div>
              ))}
              {abierta && (
                <div className="mt-2">
                  <EditorFila
                    key={`${abierta.clave}-${vuelta}`}
                    fila={abierta}
                    usos={usosPara(abierta.clave)}
                    conductor={conductorDe(abierta.conductorId)}
                    {...{ territorios, lugares, grupos, conductores, personales, calles, onLugarNuevo, onGrupoNuevo }}
                    onCambiar={(c) => cambiar(abierta.clave, c)}
                    onCerrar={() => setMirando('')}
                    onSacar={() => sacar(abierta, true)}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ol>

      <div className="z-[600] flex flex-wrap items-center gap-x-3 gap-y-3 rounded-3xl bg-(--hoja) py-3 pr-3 pl-4 shadow-(--sombra) backdrop-blur-xl [@media(min-height:700px)]:sticky [@media(min-height:700px)]:bottom-0">
        {preguntando !== '' && preguntando === porConfirmar.join() && (
          <ConfirmarRecientes textos={porConfirmar} onConfirmar={() => void guardar(true)} onRevisar={() => setPreguntando('')} />
        )}
        {sinCercanas && (
          <p className="w-full text-base text-suave">
            No se pudieron cargar las otras semanas: el aviso de territorios trabajados hace poco mira solo esta.
          </p>
        )}
        <div className={`min-w-0 flex-1 ${onCancelar ? 'basis-full compu:basis-0' : 'basis-[120px]'}`}>
          <p role="status" className="text-lg font-semibold">
            {estado}
          </p>
          {filas.length > 0 && (
            <div aria-hidden="true" className="mt-2 flex max-w-sm gap-1">
              {filas.map((f) => (
                <span key={f.clave} className={`h-1.5 flex-1 rounded-full ${faltaEnFila(f).length === 0 ? 'bg-(--azul)' : 'bg-relieve'}`} />
              ))}
            </div>
          )}
        </div>
        {onCancelar && (
          <button type="button" onClick={onCancelar} className={boton}>
            Cancelar
          </button>
        )}
        {lista ? (
          <button type="button" disabled={guardando} onClick={() => void guardar()} className={`${botonPrincipal} ${onCancelar ? 'flex-1 compu:flex-none' : ''}`}>
            {guardando ? 'Guardando…' : nueva ? 'Crear la semana' : 'Guardar cambios'}
          </button>
        ) : (
          incompletas.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMirando('')
                tocar(incompletas[0])
              }}
              className={botonPrincipal}
            >
              Completar
            </button>
          )
        )}
        {error && (
          <p role="alert" className="w-full text-lg text-peligro">
            {error}
          </p>
        )}
      </div>

      {eligiendo && (
        <ElegirConductor
          fila={eligiendo}
          filas={filas}
          conductores={conductores}
          onCerrar={() => setSinConductor('')}
          onElegir={(id) => {
            cambiar(eligiendo.clave, { conductorId: id })
            setSinConductor('')
            setMirando('')
          }}
        />
      )}
    </div>
  )
}

/** Las filas de la semana con las que cambiaron en su lugar. */
const conCambios = (todas: FilaSemana[], cambiadas: FilaSemana[]) => todas.map((f) => cambiadas.find((c) => c.clave === f.clave) ?? f)
const estaVacia = (f: FilaSemana) => !f.conductorId && f.lugarId == null && !f.lugarNuevo && f.territorios.length === 0
const tiene = (f: FilaSemana, que: Propuesto) => f.propuesto?.includes(que) ?? false

function decirPropuesta(total: number, viejos: number, sinRegistro: number): string {
  const partes = [`Ya está armada con ${total} ${total === 1 ? 'territorio' : 'territorios'}, los de cada salida cerca entre sí.`]
  if (viejos > 0) partes.push(`${viejos} ${viejos === 1 ? 'llevaba' : 'llevaban'} más de cuatro meses esperando.`)
  if (sinRegistro > 0) partes.push(`${sinRegistro} todavía no ${sinRegistro === 1 ? 'tiene' : 'tienen'} ninguna salida anotada.`)
  return partes.join(' ')
}

/** "Las 11 salidas están completas.", "Falta un conductor para crear la semana." o cuántas van. */
function decirEstado(filas: FilaSemana[], incompletas: FilaSemana[]): string {
  if (filas.length === 0) return 'Todavía no hay salidas.'
  if (incompletas.length === 0) return filas.length === 1 ? 'La salida está completa.' : `Las ${filas.length} salidas están completas.`
  if (incompletas.every((f) => faltaEnFila(f).join() === 'conductor')) return incompletas.length === 1 ? 'Falta un conductor.' : `Faltan ${incompletas.length} conductores.`
  return `${filas.length - incompletas.length} de ${filas.length} salidas completas.`
}

/** Una salida en la semana: la hora, quién conduce y a dónde van. */
function TarjetaSalida({ fila, conductor, lugares, grupos, abierta, onTocar }: { fila: FilaSemana; conductor?: string; lugares: Lugar[]; grupos: Grupo[]; abierta: boolean; onTocar: () => void }) {
  const falta = faltaEnFila(fila).filter((f) => f !== 'conductor')
  const grupo = quienes(fila, grupos)
  return (
    <button
      type="button"
      aria-expanded={abierta}
      onClick={onTocar}
      className={`flex min-w-0 items-center gap-3 rounded-2xl px-3 py-2 text-left leading-snug compu:py-1.5 compu:leading-[1.3] ${
        abierta ? 'bg-primario text-sobre-primario' : conductor ? 'bg-relieve hover:bg-(--relieve-fuerte)' : 'border-2 border-dashed border-control hover:bg-relieve'
      }`}
    >
      {conductor && !abierta ? (
        <Circulo color="azul">{iniciales(conductor)}</Circulo>
      ) : (
        <span aria-hidden="true" className={`grid size-[38px] shrink-0 place-items-center rounded-full font-bold ${abierta ? 'bg-white text-[0.8125rem] text-(--azul)' : 'bg-relieve text-lg'}`}>
          {conductor ? iniciales(conductor) : '?'}
        </span>
      )}
      <span className="min-w-0 flex-1 text-base">
        <span className="block font-semibold break-words">
          {fila.hora ? horaSinCero(fila.hora) : 'Sin hora'}, {conductor ?? 'falta conductor'}
        </span>
        <span className="block">{fila.telefono ? 'Por teléfono' : fila.territorios.length > 0 ? `${fila.territorios.length === 1 ? 'Territorio' : 'Territorios'} ${fila.territorios.join('-')}` : 'Sin territorios'}</span>
        <span className={`block compu:truncate ${abierta ? 'opacity-85' : 'text-suave'}`}>
          {falta.length > 0 ? `${mayuscula(decirFalta(falta))}.` : [mayuscula(grupo), !fila.telefono && (fila.lugarNuevo ?? lugares.find((l) => l.id === fila.lugarId))?.nombre].filter(Boolean).join(', ')}
        </span>
      </span>
    </button>
  )
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
