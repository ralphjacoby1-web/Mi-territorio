import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { cargarCalles, esquinasRecomendadas, type Calles, type Esquina } from '../calles/calles'
import { AvisoRecientes, ConfirmarRecientes } from '../historial/AvisoRecientes'
import { DIAS_MISMA_FRANJA, franjaDe, recientesDe, textoReciente, usosDe, type Uso } from '../historial/historial'
import type { Territorio } from '../mapa/territorios'
import { boton, botonPrincipal, campo, etiqueta, tarjeta } from '../salidas/estilos'
import { MapaSalida } from '../salidas/MapaSalida'
import {
  cargarSalidas,
  fechaDeSalida,
  guardarLugar,
  personalesAbiertos,
  textoBloqueado,
  textoDeError,
  type Grupo,
  type Lugar,
  type Persona,
  type Salida,
  type TerritorioPersonal,
} from '../salidas/salidas'
import {
  DIAS,
  diaDe,
  faltaEnFila,
  filaDeFija,
  grupoCorto,
  guardarFija,
  guardarSemana,
  leerNumeros,
  ordenarGrupos,
  sumarDias,
  type DatosFija,
  type FilaSemana,
  type SalidaFija,
} from './planilla'
import { SelectorGrupos } from './SelectorGrupos'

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

/** Se completan las salidas de la semana, un día a la vez, y se guardan todas juntas. */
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
  const [filas, setFilas] = useState(filasIniciales)
  const [primeraVez] = useState(filasIniciales.length === 0)
  const [dia, setDia] = useState(() => {
    const primera = filasIniciales.find((f) => faltaEnFila(f).length > 0) ?? filasIniciales[0]
    return primera ? diaDe(primera.fecha) : 1
  })
  const arriba = useRef<HTMLDivElement>(null)
  const [calles, setCalles] = useState<Calles | null>(null)
  const [cercanas, setCercanas] = useState<Salida[]>([])
  const [sinCercanas, setSinCercanas] = useState(false)
  /** Los avisos que se están por confirmar; si cambian, se vuelve a preguntar. */
  const [preguntando, setPreguntando] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // Las salidas de alrededor, para avisar si un territorio se trabajó hace poco.
    let vigente = true
    cargarSalidas(auth.client, { desde: sumarDias(lunes, 1 - DIAS_MISMA_FRANJA), hasta: sumarDias(lunes, 5 + DIAS_MISMA_FRANJA) }).then(
      (s) => vigente && setCercanas(s),
      () => vigente && setSinCercanas(true),
    )
    return () => {
      vigente = false
    }
  }, [auth.client, lunes])

  useEffect(() => {
    // Sin las calles no hay esquinas recomendadas, pero la semana se arma igual.
    cargarCalles().then(setCalles, () => {})
  }, [])

  function cambiar(clave: string, cambio: Partial<FilaSemana>) {
    const nuevas = filas.map((f) => (f.clave === clave ? { ...f, ...cambio } : f))
    setFilas(nuevas)
    onFilas?.(nuevas)
  }

  const numeroAId = useMemo(() => new Map(territorios.map((t) => [t.numero, t.id])), [territorios])
  const completas = filas.filter((f) => faltaEnFila(f).length === 0).length
  const lista = filas.length > 0 && completas === filas.length

  const usosGuardados = useMemo(() => usosDe(cercanas.filter((s) => !filas.some((f) => f.salidaId === s.id))), [cercanas, filas])
  /** Los usos que ve una salida: las guardadas de alrededor y las otras de esta semana. */
  function usosPara(clave: string): Uso[] {
    const deLaSemana = filas
      .filter((f) => f.clave !== clave && !f.telefono)
      .map((f) => ({ fecha: f.fecha, hora: f.hora, conductor: conductores.find((c) => c.id === f.conductorId)?.nombre ?? '', territorios: f.territorios }))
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

  async function guardar(confirmado = false) {
    setError('')
    if (porConfirmar.length > 0 && !confirmado) return setPreguntando(porConfirmar.join())
    setPreguntando('')
    setGuardando(true)
    try {
      await guardarSemana(auth.client, lunes, filas, numeroAId)
      onGuardada()
    } catch (err) {
      setError(textoDeError(err))
      setGuardando(false)
    }
  }

  const dias = DIAS.map((nombre, i) => {
    const numero = i + 1
    const delDia = filas.filter((f) => diaDe(f.fecha) === numero)
    return { numero, nombre, filas: delDia, completas: delDia.filter((f) => faltaEnFila(f).length === 0).length }
  })
  const actual = dias[dia - 1]
  // La primera vez se pasa por los siete días para cargar los horarios; después, solo por los que tienen salida.
  const recorrido = dias.filter((d) => primeraVez || d.filas.length > 0)
  const siguiente = recorrido.find((d) => d.numero > dia) ?? recorrido.find((d) => d.numero !== dia && d.completas < d.filas.length)
  const anterior = recorrido.findLast((d) => d.numero < dia)

  function irAlDia(numero: number) {
    setDia(numero)
    arriba.current?.scrollIntoView?.({ block: 'start' })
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
    setFilas([...filas, filaDeFija(fija, lunes)].sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)))
    onFijaNueva?.(fija)
  }

  return (
    <div ref={arriba} className="flex flex-col gap-5">
      <nav aria-label="Días de la semana" className="grid grid-cols-7 gap-1 sm:gap-2">
        {dias.map((d) => {
          const lista = d.filas.length > 0 && d.completas === d.filas.length
          const estado = d.filas.length === 0 ? 'sin salidas' : lista ? 'completo' : `${d.completas} de ${d.filas.length}`
          return (
            <button
              key={d.numero}
              type="button"
              aria-label={`${d.nombre}, ${estado}`}
              aria-current={d.numero === dia ? 'step' : undefined}
              onClick={() => irAlDia(d.numero)}
              className={`flex min-h-14 flex-col items-center justify-center rounded-xl border text-base font-semibold ${
                d.numero === dia
                  ? 'border-primario bg-primario text-sobre-primario'
                  : lista
                    ? 'border-green-600 bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200'
                    : 'border-control'
              } ${d.filas.length === 0 && d.numero !== dia ? 'text-suave' : ''}`}
            >
              <span className="sm:hidden">{d.nombre.slice(0, 3)}</span>
              <span className="hidden sm:inline">{d.nombre}</span>
              <span className="text-sm font-normal">{d.filas.length === 0 ? '–' : lista ? '✓' : `${d.completas}/${d.filas.length}`}</span>
            </button>
          )
        })}
      </nav>

      <section aria-label={actual.nombre} className="flex flex-col gap-3">
        <h2 className="font-titulo text-2xl leading-tight font-medium tracking-tight">{fechaDeSalida(sumarDias(lunes, dia - 1))}</h2>
        {actual.filas.length === 0 && (
          <p className="text-lg">
            {nueva ? 'Este día no tiene salidas. Si hay, agregá el horario; si no, seguí con el próximo día.' : 'Este día no tiene salidas.'}
          </p>
        )}
        <div className="grid items-start gap-3 xl:grid-cols-2">
          {actual.filas.map((f) => (
            <EditorFila
              key={f.clave}
              fila={f}
              usos={usosPara(f.clave)}
              {...{ territorios, lugares, grupos, conductores, personales, calles, onLugarNuevo, onGrupoNuevo }}
              onCambiar={(c) => cambiar(f.clave, c)}
            />
          ))}
        </div>
        {nueva && <AgregarHorario key={dia} dia={dia} grupos={grupos} onGrupoNuevo={onGrupoNuevo} onAgregar={agregarHorario} />}
      </section>

      <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-tarjeta px-4 py-3 compu:sticky compu:bottom-0 compu:z-[600] compu:shadow-lg">
        {preguntando !== '' && preguntando === porConfirmar.join() && (
          <ConfirmarRecientes textos={porConfirmar} onConfirmar={() => void guardar(true)} onRevisar={() => setPreguntando('')} />
        )}
        {sinCercanas && (
          <p className="w-full text-base text-amber-800 dark:text-amber-300">
            No se pudieron cargar las otras semanas: el aviso de territorios trabajados hace poco mira solo esta.
          </p>
        )}
        <p role="status" className="w-full text-lg font-medium sm:w-auto">
          {filas.length === 0
            ? 'Todavía no hay salidas.'
            : lista
              ? `Las ${filas.length} salidas están completas.`
              : `${completas} de ${filas.length} salidas completas.`}
        </p>
        {anterior && (
          <button type="button" onClick={() => irAlDia(anterior.numero)} className={boton}>
            Volver
          </button>
        )}
        {siguiente && (
          <button type="button" onClick={() => irAlDia(siguiente.numero)} className={lista ? boton : botonPrincipal}>
            Seguir con el {siguiente.nombre.toLowerCase()}
          </button>
        )}
        {lista && (
          <button type="button" disabled={guardando} onClick={() => void guardar()} className={botonPrincipal}>
            {guardando ? 'Guardando…' : nueva ? 'Crear la semana' : 'Guardar cambios'}
          </button>
        )}
        {onCancelar && (
          <button type="button" onClick={onCancelar} className={boton}>
            Cancelar
          </button>
        )}
        {error && (
          <p role="alert" className="w-full text-lg text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}

/** Suma un horario al día que se está completando. Queda para todas las semanas. */
function AgregarHorario({
  dia,
  grupos,
  onGrupoNuevo,
  onAgregar,
}: {
  dia: number
  grupos: Grupo[]
  onGrupoNuevo: (g: Grupo) => void
  onAgregar: (h: DatosFija) => Promise<void>
}) {
  const [abierto, setAbierto] = useState(false)
  const [hora, setHora] = useState('')
  const [toda, setToda] = useState(false)
  const [elegidos, setElegidos] = useState<number[]>([])
  const [telefono, setTelefono] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  async function agregar(e: FormEvent) {
    e.preventDefault()
    if (!hora) return setError('Poné la hora.')
    if (!toda && elegidos.length === 0) return setError('Elegí los grupos, o toda la congregación.')
    setError('')
    setGuardando(true)
    try {
      await onAgregar({ id: null, dia, hora, toda, telefono, grupos: elegidos })
      setAbierto(false)
      setHora('')
      setToda(false)
      setElegidos([])
      setTelefono(false)
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} className={`${boton} self-start`}>
        + Agregar un horario al {DIAS[dia - 1].toLowerCase()}
      </button>
      {abierto && (
        <Dialogo titulo={`Agregar un horario al ${DIAS[dia - 1].toLowerCase()}`} onCerrar={() => setAbierto(false)}>
          <form onSubmit={agregar} aria-label="Horario nuevo" className="flex flex-col gap-4">
            <label className={`${etiqueta} max-w-44`}>
              ¿A qué hora?
              <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={campo} />
            </label>
            <p className="text-lg font-medium">¿Quiénes van?</p>
            <SelectorGrupos
              grupos={grupos}
              toda={toda}
              elegidos={elegidos}
              onCambiar={(c) => {
                setToda(c.toda)
                setElegidos(c.grupos)
              }}
              onGrupoNuevo={onGrupoNuevo}
            />
            <Telefono activo={telefono} onCambiar={setTelefono} />
            <p className="text-base text-suave">Este horario queda para todas las semanas.</p>
            {error && (
              <p role="alert" className="text-base text-red-700 dark:text-red-400">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={guardando} className={botonPrincipal}>
                Agregar horario
              </button>
              <button type="button" onClick={() => setAbierto(false)} className={boton}>
                Cancelar
              </button>
            </div>
          </form>
        </Dialogo>
      )}
    </>
  )
}

function Telefono({ activo, onCambiar }: { activo: boolean; onCambiar: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-lg">
      <input type="checkbox" className="size-5" checked={activo} onChange={(e) => onCambiar(e.target.checked)} />
      Por teléfono (Zoom, sin territorio)
    </label>
  )
}

function EditorFila({
  fila,
  usos,
  territorios,
  lugares,
  grupos,
  conductores,
  personales,
  calles,
  onLugarNuevo,
  onGrupoNuevo,
  onCambiar,
}: {
  fila: FilaSemana
  usos: Uso[]
  territorios: Territorio[]
  lugares: Lugar[]
  grupos: Grupo[]
  conductores: Persona[]
  personales: TerritorioPersonal[]
  calles: Calles | null
  onLugarNuevo: (l: Lugar) => void
  onGrupoNuevo: (g: Grupo) => void
  onCambiar: (c: Partial<FilaSemana>) => void
}) {
  const auth = useAuth()
  const [texto, setTexto] = useState(fila.territorios.join('-'))
  const [enMapa, setEnMapa] = useState(false)
  const [punto, setPunto] = useState<{ lat: number; lng: number } | null>(null)
  const [nombre, setNombre] = useState('')
  const [direccion, setDireccion] = useState('')
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState(!fila.toda && fila.grupos.length === 0)

  // Los que ya estaban en la salida guardada se quedan: pueden ser de antes de la entrega.
  const [deAntes] = useState(fila.territorios)
  const abiertos = personalesAbiertos(personales)
  const bloqueado = (n: number) => abiertos.has(n) && !deAntes.includes(n)
  const bloqueados = leerNumeros(texto).filter(bloqueado)
  const inexistentes = leerNumeros(texto).filter((n) => !territorios.some((t) => t.numero === n))
  const clave = fila.territorios.join('-')
  const recomendadas = useMemo(() => {
    if (!calles) return []
    const numeros = clave.split('-').map(Number)
    return esquinasRecomendadas(
      territorios.filter((t) => numeros.includes(t.numero)).map((t) => t.limite),
      calles,
    )
  }, [calles, clave, territorios])

  const avisos = fila.territorios.flatMap((n) => {
    const lista: string[] = []
    const p = abiertos.get(n)
    if (p) lista.push(`El ${n} lo tiene ${p.publicador} en forma personal.`)
    return lista
  })

  async function guardarYElegir(l: Esquina & { direccion?: string }) {
    setError('')
    const existente = lugares.find((x) => x.nombre.toLowerCase() === l.nombre.trim().toLowerCase() && (x.direccion ?? '') === (l.direccion ?? '').trim())
    if (existente) return onCambiar({ lugarId: existente.id })
    try {
      const datos = { nombre: l.nombre.trim(), direccion: (l.direccion ?? '').trim(), lat: l.lat, lng: l.lng }
      const id = await guardarLugar(auth.client, { id: null, ...datos })
      onLugarNuevo({ ...datos, id, direccion: datos.direccion || null })
      onCambiar({ lugarId: id })
    } catch (err) {
      setError(textoDeError(err))
    }
  }

  async function guardarDelMapa() {
    if (!punto) return
    if (!nombre.trim()) return setError('Escribí un nombre para el lugar de encuentro.')
    await guardarYElegir({ nombre, direccion, ...punto })
    setEnMapa(false)
    setPunto(null)
    setNombre('')
    setDireccion('')
  }

  const falta = faltaEnFila(fila)

  return (
    <article aria-label={`Salida del ${fechaDeSalida(fila.fecha)} a las ${fila.hora || 'sin hora'}`} className={`${tarjeta} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-titulo text-2xl leading-tight font-medium tracking-tight">
          {fila.hora || 'Sin hora'} · {quienes(fila, grupos)}
          {fila.telefono && ' · Por teléfono'}
        </h3>
        <button type="button" aria-expanded={abierta} onClick={() => setAbierta(!abierta)} className={boton}>
          {abierta ? 'Listo' : 'Cambiar hora o grupos'}
        </button>
      </div>
      {abierta && (
        <div className="flex flex-col gap-3 rounded-2xl bg-relieve p-3">
          <label className={`${etiqueta} max-w-44`}>
            Hora de esta semana
            <input type="time" value={fila.hora} onChange={(e) => onCambiar({ hora: e.target.value })} className={campo} />
          </label>
          <SelectorGrupos grupos={grupos} toda={fila.toda} elegidos={fila.grupos} onCambiar={onCambiar} onGrupoNuevo={onGrupoNuevo} />
          <Telefono activo={fila.telefono} onCambiar={(telefono) => onCambiar({ telefono })} />
        </div>
      )}
      <label className={etiqueta}>
        Conductor
        <select value={fila.conductorId} onChange={(e) => onCambiar({ conductorId: e.target.value })} className={campo}>
          <option value="">Elegí quién conduce</option>
          {conductores.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </label>
      {!fila.telefono && (
        <>
          <div className="grid gap-3 sm:grid-cols-[170px_1fr]">
            <label className={etiqueta}>
              Territorios
              <input
                value={texto}
                placeholder="Ej.: 4-5"
                onChange={(e) => {
                  setTexto(e.target.value)
                  onCambiar({ territorios: leerNumeros(e.target.value).filter((n) => territorios.some((t) => t.numero === n) && !bloqueado(n)) })
                }}
                className={campo}
              />
            </label>
            <label className={etiqueta}>
              Lugar de encuentro
              <select
                value={fila.lugarId ?? ''}
                onChange={(e) => {
                  const v = e.target.value
                  if (v.startsWith('esquina-')) void guardarYElegir(recomendadas[Number(v.slice(8))])
                  else onCambiar({ lugarId: v ? Number(v) : null })
                }}
                className={campo}
              >
                <option value="">Elegí dónde se juntan</option>
                {recomendadas.length > 0 && (
                  <optgroup label="Recomendados por los territorios">
                    {recomendadas.map((e, i) => (
                      <option key={`${e.nombre}-${i}`} value={`esquina-${i}`}>
                        {e.nombre}
                      </option>
                    ))}
                  </optgroup>
                )}
                {lugares.length > 0 && (
                  <optgroup label="Lugares guardados">
                    {lugares.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nombre}
                        {l.direccion ? ` (${l.direccion})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          </div>
          <button type="button" aria-expanded={enMapa} onClick={() => setEnMapa(!enMapa)} className={`${boton} self-start`}>
            {enMapa ? 'Cerrar el mapa' : 'Marcar otro lugar en el mapa'}
          </button>
          {enMapa && (
            <div className="flex flex-col gap-2">
              <MapaSalida
                territorios={territorios}
                seleccionados={fila.territorios}
                personales={personales}
                lugares={lugares}
                lugarElegido={fila.lugarId}
                onElegirLugar={(id) => {
                  onCambiar({ lugarId: id })
                  setEnMapa(false)
                }}
                marcandoPunto
                onMarcarPunto={(lat, lng) => setPunto({ lat, lng })}
                puntoNuevo={punto}
                acercarALoElegido
                className="h-[45vh] min-h-[300px] w-full rounded-[1.875rem]"
              />
              {punto ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className={etiqueta}>
                    Nombre del lugar
                    <input value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
                  </label>
                  <label className={etiqueta}>
                    Dirección (opcional)
                    <input value={direccion} onChange={(e) => setDireccion(e.target.value)} className={campo} />
                  </label>
                  <button type="button" onClick={() => void guardarDelMapa()} className={`${botonPrincipal} justify-self-start`}>
                    Guardar lugar
                  </button>
                </div>
              ) : (
                <p className="text-base text-suave">Tocá el mapa donde se juntan.</p>
              )}
            </div>
          )}
        </>
      )}
      {!fila.telefono && bloqueados.length > 0 && (
        <ul role="alert" className="rounded-2xl bg-red-100 px-4 py-2.5 text-base text-red-900 dark:bg-red-950 dark:text-red-200">
          {bloqueados.map((n) => (
            <li key={n}>{textoBloqueado(abiertos.get(n)!)}</li>
          ))}
        </ul>
      )}
      {!fila.telefono && (inexistentes.length > 0 || avisos.length > 0) && (
        <ul className="rounded-2xl bg-amber-100 px-4 py-2.5 text-base text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {inexistentes.map((n) => (
            <li key={n}>No hay un territorio {n}.</li>
          ))}
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
      {!fila.telefono && (
        <AvisoRecientes
          recientes={recientesDe(fila.territorios, fila.fecha, fila.hora, usos)}
          fecha={fila.fecha}
          hora={fila.hora}
          territorios={territorios}
          usos={usos}
          excluidos={[...fila.territorios, ...abiertos.keys()]}
          onReemplazar={(n, por) => {
            const nuevos = fila.territorios.map((x) => (x === n ? por : x))
            setTexto(nuevos.join('-'))
            onCambiar({ territorios: nuevos })
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-base text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <p className={`text-base ${falta.length ? 'text-amber-800 dark:text-amber-300' : 'text-green-700 dark:text-green-400'}`}>
        {falta.length ? `Falta: ${falta.join(', ')}.` : 'Completa.'}
      </p>
    </article>
  )
}

function quienes(fila: FilaSemana, grupos: Grupo[]): string {
  if (fila.toda) return 'Toda la congregación'
  const elegidos = ordenarGrupos(grupos.filter((g) => fila.grupos.includes(g.id)))
  if (elegidos.length === 0) return 'Sin grupos'
  return `${elegidos.length === 1 ? 'Grupo' : 'Grupos'} ${elegidos.map((g) => grupoCorto(g.nombre)).join('-')}`
}
