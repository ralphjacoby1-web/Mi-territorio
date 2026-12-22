import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import type { FeatureCollection } from 'geojson'
import { useNavigate } from 'react-router'
import { useCompu } from '../compu'
import { Dialogo } from '../Dialogo'
import { useAuth } from '../auth/auth-context'
import { MapaTerritorios, type ControlMapa, type Edicion, type Herramienta } from '../mapa/MapaTerritorios'
import { FichaTerritorio } from '../mapa/FichaTerritorio'
import { PanelFlotante } from '../mapa/PanelFlotante'
import { TiposTerritorio, type Asignando } from '../mapa/TiposTerritorio'
import { LeyendaVista, SelectorVista } from '../mapa/VistaMapa'
import { useVista } from '../mapa/useVista'
import { pintar, type Pintura } from '../mapa/vistas'
import {
  armarCopia,
  asignarTipo,
  cargarTerritorios,
  cargarTipos,
  colorDe,
  guardarLimite,
  leerCopia,
  quitarLimite,
  restaurarCopia,
  type Territorio,
  type Tipo,
} from '../mapa/territorios'
import { cargarPersonales, personalesAbiertos, type TerritorioPersonal } from '../salidas/salidas'
import { boton as botonDialogo, botonPeligro, botonPrincipal } from '../salidas/estilos'

type Estado = { tipo: 'cargando' } | { tipo: 'error' } | { tipo: 'listo'; territorios: Territorio[] }

const HERRAMIENTAS: { id: Herramienta; nombre: string; ayuda: string }[] = [
  {
    id: 'vertices',
    nombre: 'Mover vértices',
    ayuda: 'Arrastrá un vértice para moverlo. Para agregar uno, arrastrá el puntito del medio de un lado.',
  },
  { id: 'borrar-vertice', nombre: 'Borrar vértices', ayuda: 'Tocá un vértice para borrarlo.' },
  { id: 'mover-arista', nombre: 'Mover lados', ayuda: 'Arrastrá un lado para correrlo entero, con sus dos vértices.' },
  { id: 'borrar-arista', nombre: 'Borrar lados', ayuda: 'Tocá un lado para borrarlo: sus dos vértices se juntan en uno.' },
]

const botonChico = 'min-h-11 rounded-2xl border border-control/60 px-3 py-1.5 text-base leading-tight font-medium hover:bg-(--vidrio-elegido) disabled:opacity-40'
const botonChicoActivo = 'pildora min-h-11 rounded-2xl px-3 py-1.5 text-base leading-tight font-medium disabled:opacity-40'
const campo = 'min-h-11 w-full min-w-0 rounded-2xl border border-control bg-tarjeta px-3 py-1.5 text-base'
/** Botones redondos de vidrio, al lado del buscador. */
const redondo = 'vidrio pointer-events-auto flex h-[3.75rem] min-w-[3.75rem] shrink-0 items-center justify-center gap-2.5 rounded-full text-base font-medium outline-none focus-visible:ring-2 focus-visible:ring-(--yo)'

/** El inicio: el mapa a pantalla completa. Queda de fondo (alFrente = false) mientras hay una ventana abierta. */
export function MapaPage({ alFrente }: { alFrente: boolean }) {
  const auth = useAuth()
  const navegar = useNavigate()
  const compu = useCompu()
  const esEncargado = auth.estado === 'con-sesion' && auth.perfil.rol === 'encargado'
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [enfocado, setEnfocado] = useState<number | null>(null)
  const [buscado, setBuscado] = useState('')
  const [aviso, setAviso] = useState('')

  const [edicion, setEdicion] = useState<Edicion>({ tipo: 'nada' })
  const [cambiado, setCambiado] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const [confirmarQuitar, setConfirmarQuitar] = useState(false)
  const [numeroNuevo, setNumeroNuevo] = useState('')
  const [copiaPendiente, setCopiaPendiente] = useState<{ copia: FeatureCollection; cantidad: number } | null>(null)
  const control = useRef<ControlMapa>(null)

  const [tipos, setTipos] = useState<Tipo[]>([])
  const [personales, setPersonales] = useState<TerritorioPersonal[]>([])
  const [pestana, setPestana] = useState<'limites' | 'tipos'>('limites')
  const [asignando, setAsignando] = useState<Asignando>(null)
  const [filtroTipo, setFiltroTipo] = useState<'todos' | 'sin' | number>('todos')
  /** En el celular las vistas se abren con un botón. */
  const [verVistas, setVerVistas] = useState(false)

  const editandoAhora = useRef(false)
  useEffect(() => {
    editandoAhora.current = edicion.tipo !== 'nada'
  }, [edicion.tipo])

  // Se vuelve a pedir al cerrar una ventana: ahí se pudo cerrar una salida o cambiar un plazo.
  const cargado = useRef(false)
  useEffect(() => {
    if (cargado.current && !alFrente) return
    let vigente = true
    cargarTerritorios(auth.client)
      .then((territorios) => {
        // Si ya empezó a editar, la lista nueva le borraría lo que está moviendo.
        if (!vigente || editandoAhora.current) return
        cargado.current = true
        setEstado({ tipo: 'listo', territorios })
      })
      .catch(() => vigente && setEstado((e) => (e.tipo === 'listo' ? e : { tipo: 'error' })))
    // Si los tipos no se pueden traer, el mapa se ve igual (sin filtro por tipo).
    cargarTipos(auth.client)
      .then((t) => vigente && setTipos(t))
      .catch(() => {})
    // Tampoco frenan el mapa los personales.
    cargarPersonales(auth.client)
      .then((p) => vigente && setPersonales(p))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [auth.client, alFrente])

  const abiertos = useMemo(() => personalesAbiertos(personales), [personales])
  // Al editar se ven los colores de siempre.
  const editandoMapa = edicion.tipo !== 'nada'
  const enRojo = useMemo(() => new Map(editandoMapa ? [] : [...abiertos].map(([n, p]) => [n, p.publicador] as const)), [abiertos, editandoMapa])

  const territorios = useMemo(() => (estado.tipo === 'listo' ? estado.territorios : []), [estado])
  const datosVista = useVista(auth.client, territorios, abiertos, alFrente)
  const { vista, enSemana, ultimas, fecha } = datosVista
  const visibles =
    editandoMapa || vista !== 'tipos' || filtroTipo === 'todos'
      ? territorios
      : territorios.filter((t) => (filtroTipo === 'sin' ? t.tipo_id == null : t.tipo_id === filtroTipo))
  const fichaDe = edicion.tipo === 'nada' && enfocado != null ? territorios.find((t) => t.numero === enfocado) : undefined
  const editandoTipos = edicion.tipo === 'elegir' && pestana === 'tipos'
  const pintarTerritorio = useCallback(
    (t: Territorio): Pintura => {
      const elegido = t.numero === enfocado
      // Al editar los límites cada uno va de un color distinto, para no confundir los bordes.
      if (editandoMapa && !editandoTipos) return { relleno: colorDe(t.numero), opacidad: elegido ? 0.35 : 0.16, borde: colorDe(t.numero), grosor: elegido ? 5 : 2 }
      return pintar(t, {
        vista: editandoTipos ? 'tipos' : vista,
        personal: enRojo.has(t.numero),
        elegido,
        enSemana: enSemana.has(t.numero),
        ultima: ultimas?.get(t.numero),
        fecha,
      })
    },
    [enfocado, editandoMapa, editandoTipos, vista, enRojo, enSemana, ultimas, fecha],
  )

  /** Cambia el tipo de un territorio en la lista que se muestra. */
  function ponerTipoLocal(numero: number, tipo: Tipo | null) {
    setEstado((e) =>
      e.tipo === 'listo'
        ? {
            tipo: 'listo',
            territorios: e.territorios.map((t) =>
              t.numero === numero ? { ...t, tipo: tipo?.nombre ?? null, tipo_id: tipo?.id ?? null, tipo_color: tipo?.color ?? null } : t,
            ),
          }
        : e,
    )
  }

  /** Después de crear, renombrar, recolorear o borrar un tipo, actualiza los territorios que lo tienen. */
  function cambiarTipos(nuevos: Tipo[]) {
    setTipos(nuevos)
    const porId = new Map(nuevos.map((t) => [t.id, t]))
    setEstado((e) =>
      e.tipo === 'listo'
        ? {
            tipo: 'listo',
            territorios: e.territorios.map((t) => {
              if (t.tipo_id == null) return t
              const tipo = porId.get(t.tipo_id)
              return { ...t, tipo: tipo?.nombre ?? null, tipo_id: tipo?.id ?? null, tipo_color: tipo?.color ?? null }
            }),
          }
        : e,
    )
    if (typeof filtroTipo === 'number' && !porId.has(filtroTipo)) setFiltroTipo('todos')
  }

  async function asignar(numero: number, tipo: Tipo | null) {
    setMensaje(null)
    try {
      await asignarTipo(auth.client, numero, tipo?.id ?? null)
      ponerTipoLocal(numero, tipo)
      setMensaje({ ok: true, texto: tipo ? `Territorio ${numero}: ${tipo.nombre}.` : `El territorio ${numero} quedó sin tipo.` })
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    }
  }
  const editando = edicion.tipo === 'editar' || edicion.tipo === 'dibujar' ? edicion : null

  function buscar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // En el celular el teclado taparía la ficha.
    ;(document.activeElement as HTMLElement | null)?.blur()
    const numero = Number(buscado)
    if (territorios.some((t) => t.numero === numero)) {
      setEnfocado(numero)
      setAviso('')
      if (edicion.tipo !== 'nada') empezarAEditar(numero)
    } else {
      setAviso(`No hay un territorio ${buscado}.`)
    }
  }

  function empezarAEditar(numero: number) {
    setEdicion({ tipo: 'editar', numero, herramienta: 'vertices' })
    setEnfocado(numero)
    setCambiado(false)
    setConfirmarQuitar(false)
    setMensaje(null)
  }

  const elegir = useCallback(
    (numero: number) => {
      if (edicion.tipo === 'elegir' && asignando) void asignar(numero, asignando.tipo)
      else if (edicion.tipo === 'elegir') empezarAEditar(numero)
      else setEnfocado(numero)
    },
    // asignar y empezarAEditar solo usan setters y el cliente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [edicion.tipo, asignando],
  )
  const alCambiar = useCallback(() => setCambiado(true), [])

  function volverAElegir() {
    setEdicion({ tipo: 'elegir' })
    setCambiado(false)
    setConfirmarQuitar(false)
  }

  function dibujarNuevo(e: FormEvent) {
    e.preventDefault()
    const numero = Number(numeroNuevo)
    if (!Number.isInteger(numero) || numero < 1) {
      setMensaje({ ok: false, texto: 'Escribí el número del territorio que vas a dibujar.' })
      return
    }
    if (territorios.some((t) => t.numero === numero)) {
      setMensaje({ ok: false, texto: `El territorio ${numero} ya está en el mapa. Tocalo para corregirlo.` })
      return
    }
    setEdicion({ tipo: 'dibujar', numero, herramienta: 'vertices' })
    setCambiado(false)
    setMensaje(null)
    setNumeroNuevo('')
  }

  async function guardar() {
    if (!editando) return
    const limite = control.current?.limite()
    if (!limite) {
      setMensaje({ ok: false, texto: 'Todavía no dibujaste el territorio.' })
      return
    }
    setGuardando(true)
    try {
      await guardarLimite(auth.client, editando.numero, limite)
      const numero = editando.numero
      // Uno nuevo se vuelve a pedir: la base le da el id, y si ya existía sin límite trae su tipo y su historial.
      const deLaBase = territorios.some((t) => t.numero === numero) ? null : await cargarTerritorios(auth.client).catch(() => null)
      setEstado((e) => {
        if (deLaBase) return { tipo: 'listo', territorios: deLaBase }
        if (e.tipo !== 'listo') return e
        const existe = e.territorios.some((t) => t.numero === numero)
        const lista = existe
          ? e.territorios.map((t) => (t.numero === numero ? { ...t, limite } : t))
          : [...e.territorios, { id: 0, numero, nombre: null, tipo: null, limite }].sort((a, b) => a.numero - b.numero)
        return { tipo: 'listo', territorios: lista }
      })
      setMensaje({ ok: true, texto: `Se guardó el territorio ${numero}.` })
      setEdicion({ tipo: 'elegir' })
      setCambiado(false)
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    } finally {
      setGuardando(false)
    }
  }

  async function quitar() {
    if (edicion.tipo !== 'editar') return
    const numero = edicion.numero
    setGuardando(true)
    try {
      await quitarLimite(auth.client, numero)
      setEstado((e) => (e.tipo === 'listo' ? { tipo: 'listo', territorios: e.territorios.filter((t) => t.numero !== numero) } : e))
      setMensaje({ ok: true, texto: `Se quitó el territorio ${numero} del mapa. Lo podés volver a dibujar con el mismo número.` })
      setEnfocado(null)
      volverAElegir()
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    } finally {
      setGuardando(false)
    }
  }

  function exportar() {
    const copia = armarCopia(territorios)
    const nombre = auth.estado === 'con-sesion' ? (auth.perfil.congregacion?.nombre ?? 'congregacion') : 'congregacion'
    const fecha = new Date()
    const dia = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
    const archivo = `territorios-${nombre
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')}-${dia}.geojson`
    const url = URL.createObjectURL(new Blob([JSON.stringify(copia)], { type: 'application/geo+json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = archivo
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMensaje({ ok: true, texto: `Se descargó ${archivo} con ${copia.features.length} territorios. Guardalo en un lugar seguro.` })
  }

  async function elegirCopia(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    try {
      setCopiaPendiente(leerCopia(await archivo.text()))
      setMensaje(null)
    } catch (err) {
      setCopiaPendiente(null)
      setMensaje({ ok: false, texto: err instanceof Error ? err.message : 'No se pudo leer el archivo.' })
    }
  }

  async function cargarCopia() {
    if (!copiaPendiente) return
    setGuardando(true)
    try {
      const cantidad = await restaurarCopia(auth.client, copiaPendiente.copia)
      setEstado({ tipo: 'listo', territorios: await cargarTerritorios(auth.client) })
      setMensaje({ ok: true, texto: `Se cargó la copia: ${cantidad} territorios.` })
      setCopiaPendiente(null)
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err).replace('No se pudo guardar', 'No se pudo cargar la copia') })
    } finally {
      setGuardando(false)
    }
  }

  function terminar() {
    setAsignando(null)
    setEdicion({ tipo: 'nada' })
    setCambiado(false)
    setConfirmarQuitar(false)
    setAviso('')
  }

  // Con "atrás" se puede abrir otra pantalla mientras se edita: se deja de editar para no taparla.
  const [antesAlFrente, setAntesAlFrente] = useState(alFrente)
  if (antesAlFrente !== alFrente) {
    setAntesAlFrente(alFrente)
    if (!alFrente && edicion.tipo !== 'nada') terminar()
  }

  function deshacer() {
    control.current?.deshacerCambios()
    setCambiado(false)
  }

  const conMapa = estado.tipo === 'listo' && (territorios.length > 0 || edicion.tipo !== 'nada')
  const botonEditar = esEncargado && estado.tipo === 'listo' && edicion.tipo === 'nada' && (
    <button
      type="button"
      aria-label="Editar mapa"
      className={`${redondo} compu:pr-6 compu:pl-5`}
      onClick={() => {
        if (!alFrente) void navegar('/')
        setEdicion({ tipo: 'elegir' })
        setMensaje(null)
        setAviso('')
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4.5 19.5h4L19.2 8.8a2 2 0 0 0 0-2.8l-1.2-1.2a2 2 0 0 0-2.8 0L4.5 15.5zM13.5 6.5l4 4" />
      </svg>
      <span className="hidden compu:inline">Editar mapa</span>
    </button>
  )

  return (
    <>
      {!conMapa && (
        <div className="px-4 pt-6 compu:pl-[calc(var(--menu-costado)+20px)]">
          <h1 className="mb-3 text-3xl font-medium tracking-tight">Mapa de territorios</h1>
          {estado.tipo === 'cargando' && (
            <p role="status" className="text-xl">
              Cargando territorios…
            </p>
          )}
          {estado.tipo === 'error' && (
            <p role="alert" className="text-xl text-red-700 dark:text-red-400">
              No se pudieron cargar los territorios. Revisá la conexión y volvé a entrar.
            </p>
          )}
          {estado.tipo === 'listo' && (
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-xl">Tu congregación todavía no tiene territorios cargados.</p>
              {botonEditar}
            </div>
          )}
        </div>
      )}

      {/* El mapa ocupa toda la pantalla y lo demás flota encima. Al editar tapa también el menú. */}
      {conMapa && (
        <>
          <div className={`fixed inset-0 bg-fondo ${edicion.tipo === 'nada' ? `mapa-entero ${alFrente && fichaDe ? 'con-ficha' : ''}` : 'z-[1000]'}`}>
            <MapaTerritorios
              territorios={visibles}
              pintar={pintarTerritorio}
              pintado={editandoMapa ? editandoTipos : vista !== 'normal'}
              personales={enRojo}
              enfocado={enfocado}
              onElegir={elegir}
              edicion={edicion}
              onCambio={alCambiar}
              control={control}
              conCosasEncima={edicion.tipo === 'nada'}
              className="h-full w-full"
            />
            {/* Con una ventana abierta el mapa queda limpio, así no asoman cuadros por detrás. */}
            {alFrente && edicion.tipo === 'nada' && (
              <>
                <div className="pointer-events-none absolute top-3 right-3 left-[calc(var(--menu-costado)+12px)] z-[600] flex flex-col gap-2.5 compu:top-4 compu:right-auto compu:w-[26rem] compu:left-[calc(var(--menu-costado)+20px)]">
                  <h1 className="sr-only">Mapa de territorios</h1>
                  <p className="sr-only">
                    {territorios.length} {territorios.length === 1 ? 'territorio' : 'territorios'}
                  </p>
                  <div className="flex gap-2 compu:w-max">
                    <form onSubmit={buscar} className="vidrio pointer-events-auto flex h-[3.75rem] min-w-0 flex-1 compu:w-[19rem] items-center gap-1 rounded-full pr-1.5 focus-within:ring-2 focus-within:ring-(--yo)">
                      <label htmlFor="buscar-territorio" className="sr-only">
                        Número de territorio
                      </label>
                      <input
                        id="buscar-territorio"
                        inputMode="numeric"
                        placeholder="Número de territorio"
                        value={buscado}
                        onChange={(e) => {
                          setBuscado(e.target.value)
                          setAviso('')
                        }}
                        className="h-full min-w-0 flex-1 rounded-full bg-transparent pl-5 text-base outline-none placeholder:text-suave compu:pl-6 compu:text-lg"
                      />
                      <button type="submit" aria-label="Ver" title="Ver el territorio" className="pildora flex size-11 shrink-0 items-center justify-center rounded-full compu:size-12">
                        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <circle cx="11" cy="11" r="6.5" />
                          <path d="m16 16 4.5 4.5" />
                        </svg>
                      </button>
                    </form>
                    {!compu && (
                      <button type="button" aria-label="Cambiar la vista del mapa" aria-expanded={verVistas} onClick={() => setVerVistas((v) => !v)} className={redondo}>
                        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                          <path d="m12 4 8.5 4.5L12 13 3.5 8.5zM4 12.7l8 4.3 8-4.3M4 16.5l8 4.3 8-4.3" />
                        </svg>
                      </button>
                    )}
                    {botonEditar}
                  </div>
                  {aviso && (
                    <p role="alert" className="vidrio pointer-events-auto self-start rounded-full px-5 py-2.5 text-base font-medium">
                      {aviso}
                    </p>
                  )}
                  {!compu && verVistas && (
                    <SelectorVista
                      vista={vista}
                      onElegir={(v) => {
                        datosVista.elegir(v)
                        setVerVistas(false)
                      }}
                      className="pointer-events-auto"
                    />
                  )}
                  {/* En el celular no entra junto con la ficha. */}
                  {(compu || (!fichaDe && !verVistas)) && <LeyendaVista datos={datosVista} tipos={tipos} filtro={filtroTipo} onFiltro={setFiltroTipo} />}
                </div>
                {compu && (
                  <SelectorVista vista={vista} onElegir={datosVista.elegir} className="absolute bottom-4 left-[calc(var(--menu-costado)+20px)] z-[600] w-[26rem]" />
                )}
              </>
            )}
            {alFrente && fichaDe && (
              <FichaTerritorio
                key={`${fichaDe.id}-${abiertos.get(fichaDe.numero)?.fecha_entrega ?? ''}`}
                territorio={fichaDe}
                personal={abiertos.get(fichaDe.numero)}
                onCerrar={() => setEnfocado(null)}
                onEditar={() => empezarAEditar(fichaDe.numero)}
                onDevuelto={async () => setPersonales(await cargarPersonales(auth.client))}
                onPlazo={(dias) =>
                  setEstado((e) =>
                    e.tipo === 'listo' ? { ...e, territorios: e.territorios.map((t) => (t.id === fichaDe.id ? { ...t, plazo_aviso_dias: dias } : t)) } : e,
                  )
                }
              />
            )}
            {edicion.tipo !== 'nada' && (
              <PanelFlotante
                titulo={
                  edicion.tipo === 'dibujar' ? `Dibujando el ${edicion.numero}` : edicion.tipo === 'editar' ? `Editando el ${edicion.numero}` : 'Editar mapa'
                }
                acciones={
                  <button type="button" onClick={terminar} className="min-h-10 rounded-full px-3 text-sm font-medium hover:bg-relieve">
                    Terminar
                  </button>
                }
              >
                {edicion.tipo === 'elegir' && (
                  <div className="mb-3 grid grid-cols-2 gap-1.5" role="tablist" aria-label="Qué editar">
                    {(
                      [
                        ['limites', 'Límites'],
                        ['tipos', 'Tipos'],
                      ] as const
                    ).map(([id, nombre]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={pestana === id}
                        className={pestana === id ? botonChicoActivo : botonChico}
                        onClick={() => {
                          setPestana(id)
                          setAsignando(null)
                          setMensaje(null)
                        }}
                      >
                        {nombre}
                      </button>
                    ))}
                  </div>
                )}
                {edicion.tipo === 'elegir' && pestana === 'tipos' && (
                  <TiposTerritorio
                    client={auth.client}
                    tipos={tipos}
                    territorios={territorios}
                    onTipos={cambiarTipos}
                    asignando={asignando}
                    onAsignando={(a) => {
                      setAsignando(a)
                      setMensaje(null)
                    }}
                  />
                )}
                {edicion.tipo === 'elegir' && pestana === 'limites' && (
                  <>
                    <p className="mb-2 text-sm">Tocá el territorio que querés corregir, o buscalo por número.</p>
                    <p className="mb-2 text-sm text-suave">
                      {territorios.length} {territorios.length === 1 ? 'territorio' : 'territorios'}
                    </p>
                    <form onSubmit={buscar} className="mb-3 flex gap-2">
                      <label htmlFor="buscar-territorio" className="sr-only">
                        Número de territorio
                      </label>
                      <input
                        id="buscar-territorio"
                        inputMode="numeric"
                        placeholder="Número de territorio"
                        value={buscado}
                        onChange={(e) => setBuscado(e.target.value)}
                        className={campo}
                      />
                      <button type="submit" className={botonChico}>
                        Ver
                      </button>
                    </form>
                    {aviso && <p className="mb-2 text-sm text-red-700 dark:text-red-400">{aviso}</p>}
                    <form onSubmit={dibujarNuevo} className="flex gap-2">
                      <label htmlFor="numero-nuevo" className="sr-only">
                        Número del territorio nuevo
                      </label>
                      <input
                        id="numero-nuevo"
                        inputMode="numeric"
                        placeholder="Número nuevo"
                        value={numeroNuevo}
                        onChange={(e) => setNumeroNuevo(e.target.value)}
                        className={campo}
                      />
                      <button type="submit" className={botonChico}>
                        Dibujar territorio
                      </button>
                    </form>
                    <div className="mt-3 border-t border-borde pt-3">
                      <p className="mb-2 text-sm font-semibold">Copia de seguridad</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button type="button" className={botonChico} disabled={guardando} onClick={exportar}>
                          Exportar territorios
                        </button>
                        <label className={`${botonChico} flex cursor-pointer items-center justify-center text-center`}>
                          Cargar copia
                          <input
                            type="file"
                            accept=".geojson,.json,.csv,application/geo+json,application/json,text/csv"
                            className="sr-only"
                            onChange={elegirCopia}
                          />
                        </label>
                      </div>
                      {copiaPendiente && (
                        <Dialogo titulo="¿Cargar esta copia?" confirmar ancho="chico" onCerrar={() => setCopiaPendiente(null)}>
                          <p className="mb-4 text-lg">
                            La copia trae {copiaPendiente.cantidad} territorios. Se van a reemplazar sus límites por los del archivo. Los que no están en el
                            archivo quedan como están.
                          </p>
                          <div className="flex gap-2">
                            <button type="button" className={botonPrincipal} disabled={guardando} onClick={cargarCopia}>
                              {guardando ? 'Cargando…' : 'Sí, cargar la copia'}
                            </button>
                            <button type="button" className={botonDialogo} disabled={guardando} onClick={() => setCopiaPendiente(null)}>
                              No
                            </button>
                          </div>
                        </Dialogo>
                      )}
                    </div>
                  </>
                )}

                {editando && (
                  <>
                    {edicion.tipo === 'editar' && tipos.length > 0 && (
                      <div className="mb-2">
                        <label htmlFor="tipo-del-territorio" className="mb-1 block text-sm font-semibold">
                          Tipo
                        </label>
                        <select
                          id="tipo-del-territorio"
                          className={campo}
                          disabled={cambiado || guardando}
                          value={territorios.find((t) => t.numero === edicion.numero)?.tipo_id ?? ''}
                          onChange={(e) => void asignar(edicion.numero, tipos.find((t) => t.id === Number(e.target.value)) ?? null)}
                        >
                          <option value="">Sin tipo</option>
                          {tipos.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nombre}
                            </option>
                          ))}
                        </select>
                        {cambiado && <p className="mt-1 text-xs text-suave">Guardá el límite antes de cambiar el tipo.</p>}
                      </div>
                    )}
                    {edicion.tipo === 'dibujar' && !cambiado && (
                      <p className="mb-2 text-sm">Tocá el mapa para poner cada vértice y terminá tocando el primero.</p>
                    )}
                    <div className="mb-2 grid grid-cols-2 gap-1.5" role="group" aria-label="Herramienta">
                      {HERRAMIENTAS.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          aria-pressed={editando.herramienta === h.id}
                          className={editando.herramienta === h.id ? botonChicoActivo : botonChico}
                          onClick={() => setEdicion({ ...editando, herramienta: h.id })}
                        >
                          {h.nombre}
                        </button>
                      ))}
                    </div>
                    <p className="mb-2 text-sm text-suave">{HERRAMIENTAS.find((h) => h.id === editando.herramienta)?.ayuda}</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button type="button" className={botonChicoActivo} disabled={!cambiado || guardando} onClick={guardar}>
                        {guardando ? 'Guardando…' : 'Guardar'}
                      </button>
                      <button type="button" className={botonChico} disabled={!cambiado || guardando} onClick={deshacer}>
                        Deshacer cambios
                      </button>
                      <button type="button" className={botonChico} disabled={guardando} onClick={volverAElegir}>
                        {cambiado ? 'Salir sin guardar' : 'Elegir otro'}
                      </button>
                      {edicion.tipo === 'editar' && !confirmarQuitar && (
                        <button
                          type="button"
                          className={`${botonChico} text-red-700 dark:text-red-400`}
                          disabled={guardando}
                          onClick={() => setConfirmarQuitar(true)}
                        >
                          Quitar del mapa
                        </button>
                      )}
                    </div>
                    {edicion.tipo === 'editar' && confirmarQuitar && (
                      <Dialogo titulo={`¿Quitar el territorio ${edicion.numero}?`} confirmar ancho="chico" onCerrar={() => setConfirmarQuitar(false)}>
                        <p className="mb-4 text-lg">Sale del mapa. Su historial se guarda y lo podés volver a dibujar con el mismo número.</p>
                        <div className="flex gap-2">
                          <button type="button" className={botonPeligro} disabled={guardando} onClick={quitar}>
                            Sí, quitarlo
                          </button>
                          <button type="button" className={botonDialogo} onClick={() => setConfirmarQuitar(false)}>
                            No
                          </button>
                        </div>
                      </Dialogo>
                    )}
                  </>
                )}
                {mensaje && (
                  <p
                    role={mensaje.ok ? 'status' : 'alert'}
                    className={`mt-2 text-sm ${mensaje.ok ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}
                  >
                    {mensaje.texto}
                  </p>
                )}
              </PanelFlotante>
            )}
          </div>
        </>
      )}
    </>
  )
}

function textoDeError(err: unknown): string {
  const texto = err instanceof Error ? err.message : typeof err === 'object' && err && 'message' in err ? String(err.message) : ''
  if (/fetch|network/i.test(texto)) return 'No se pudo guardar: revisá la conexión y probá de nuevo.'
  return texto ? `No se pudo guardar: ${texto}` : 'No se pudo guardar. Probá de nuevo.'
}
