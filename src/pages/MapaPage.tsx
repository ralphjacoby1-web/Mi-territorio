import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { MapaTerritorios, type ControlMapa, type Edicion, type Herramienta } from '../mapa/MapaTerritorios'
import { PanelFlotante } from '../mapa/PanelFlotante'
import { cargarTerritorios, guardarLimite, quitarLimite, type Territorio } from '../mapa/territorios'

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

const botonChico =
  'min-h-10 rounded-xl border border-neutral-300 px-2 py-1.5 text-sm font-medium disabled:opacity-40 dark:border-neutral-700'
const botonChicoActivo =
  'min-h-10 rounded-xl bg-neutral-900 px-2 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-neutral-50 dark:text-neutral-900'
const campo = 'w-full min-w-0 rounded-xl border border-neutral-300 px-3 py-1.5 text-base dark:border-neutral-700 dark:bg-neutral-900'
const botonPrincipal =
  'min-h-11 rounded-full bg-neutral-900 px-5 py-2 text-base font-medium text-white disabled:opacity-40 dark:bg-neutral-50 dark:text-neutral-900'

export function MapaPage() {
  const auth = useAuth()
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
  const control = useRef<ControlMapa>(null)

  useEffect(() => {
    let vigente = true
    cargarTerritorios(auth.client)
      .then((territorios) => vigente && setEstado({ tipo: 'listo', territorios }))
      .catch(() => vigente && setEstado({ tipo: 'error' }))
    return () => {
      vigente = false
    }
  }, [auth.client])

  const territorios = estado.tipo === 'listo' ? estado.territorios : []
  const editando = edicion.tipo === 'editar' || edicion.tipo === 'dibujar' ? edicion : null

  function buscar(e: FormEvent) {
    e.preventDefault()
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
      if (edicion.tipo === 'elegir') empezarAEditar(numero)
      else setEnfocado(numero)
    },
    [edicion.tipo],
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
      setEstado((e) => {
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

  function terminar() {
    setEdicion({ tipo: 'nada' })
    setCambiado(false)
    setConfirmarQuitar(false)
    setAviso('')
  }

  function deshacer() {
    control.current?.deshacerCambios()
    setCambiado(false)
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Mapa de territorios</h1>
          {estado.tipo === 'listo' && (
            <p className="text-lg text-neutral-600 dark:text-neutral-400">
              {territorios.length} {territorios.length === 1 ? 'territorio' : 'territorios'}
              {enfocado != null ? ` · viendo el ${enfocado}` : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {esEncargado && estado.tipo === 'listo' && edicion.tipo === 'nada' && (
            <button
              type="button"
              className={botonPrincipal}
              onClick={() => {
                setEdicion({ tipo: 'elegir' })
                setMensaje(null)
                setAviso('')
              }}
            >
              Editar mapa
            </button>
          )}
          <Link to="/" className="text-lg underline">
            Volver al inicio
          </Link>
        </div>
      </div>

      {estado.tipo === 'cargando' && <p role="status" className="text-xl">Cargando territorios…</p>}
      {estado.tipo === 'error' && (
        <p role="alert" className="text-xl text-red-700 dark:text-red-400">
          No se pudieron cargar los territorios. Revisá la conexión y volvé a entrar.
        </p>
      )}
      {estado.tipo === 'listo' && territorios.length === 0 && edicion.tipo === 'nada' && (
        <p className="text-xl">Tu congregación todavía no tiene territorios cargados.</p>
      )}

      {estado.tipo === 'listo' && (territorios.length > 0 || edicion.tipo !== 'nada') && (
        <>
          {edicion.tipo === 'nada' && (
            <>
              <form onSubmit={buscar} className="mb-3 flex flex-wrap gap-2">
                <label htmlFor="buscar-territorio" className="sr-only">
                  Número de territorio
                </label>
                <input
                  id="buscar-territorio"
                  inputMode="numeric"
                  placeholder="Número de territorio"
                  value={buscado}
                  onChange={(e) => setBuscado(e.target.value)}
                  className="w-48 rounded-full border border-neutral-300 px-4 py-2 text-lg dark:border-neutral-700 dark:bg-neutral-900"
                />
                <button type="submit" className="rounded-full bg-neutral-900 px-5 py-2 text-lg font-medium text-white dark:bg-neutral-50 dark:text-neutral-900">
                  Ver
                </button>
                {enfocado != null && (
                  <button
                    type="button"
                    onClick={() => setEnfocado(null)}
                    className="rounded-full border border-neutral-300 px-5 py-2 text-lg dark:border-neutral-700"
                  >
                    Ver todos
                  </button>
                )}
              </form>
              {aviso && <p className="mb-2 text-lg text-red-700 dark:text-red-400">{aviso}</p>}
            </>
          )}
          {/* Al editar, el mapa ocupa toda la pantalla y las opciones van en un cuadro que se mueve. */}
          <div className={edicion.tipo === 'nada' ? 'relative' : 'fixed inset-0 z-[1000] bg-white dark:bg-neutral-950'}>
            <MapaTerritorios
              territorios={territorios}
              enfocado={enfocado}
              onElegir={elegir}
              edicion={edicion}
              onCambio={alCambiar}
              control={control}
              className={edicion.tipo === 'nada' ? 'h-[70vh] min-h-[420px] w-full rounded-2xl' : 'h-full w-full'}
            />
            {edicion.tipo !== 'nada' && (
              <PanelFlotante
                titulo={
                  edicion.tipo === 'dibujar'
                    ? `Dibujando el ${edicion.numero}`
                    : edicion.tipo === 'editar'
                      ? `Editando el ${edicion.numero}`
                      : 'Editar mapa'
                }
                acciones={
                  <button
                    type="button"
                    onClick={terminar}
                    className="min-h-10 rounded-full px-3 text-sm font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    Terminar
                  </button>
                }
              >
                {edicion.tipo === 'elegir' && (
                  <>
                    <p className="mb-2 text-sm">Tocá el territorio que querés corregir, o buscalo por número.</p>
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
                  </>
                )}

                {editando && (
                  <>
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
                    <p className="mb-2 text-sm text-neutral-600 dark:text-neutral-400">
                      {HERRAMIENTAS.find((h) => h.id === editando.herramienta)?.ayuda}
                    </p>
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
                      <div role="alertdialog" aria-label="Confirmar" className="mt-2 rounded-xl bg-red-50 p-2 dark:bg-red-950">
                        <p className="mb-2 text-sm">
                          ¿Quitar el territorio {edicion.numero} del mapa? Su historial se guarda y lo podés volver a dibujar con el mismo
                          número.
                        </p>
                        <div className="flex gap-1.5">
                          <button type="button" className={`${botonChicoActivo} bg-red-700 dark:bg-red-400`} disabled={guardando} onClick={quitar}>
                            Sí, quitarlo
                          </button>
                          <button type="button" className={botonChico} onClick={() => setConfirmarQuitar(false)}>
                            No
                          </button>
                        </div>
                      </div>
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
