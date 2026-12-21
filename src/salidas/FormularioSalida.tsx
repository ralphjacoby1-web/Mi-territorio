import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import type { Territorio } from '../mapa/territorios'
import { AvisoRecientes, ConfirmarRecientes } from '../historial/AvisoRecientes'
import { franjaDe, recientesDe, textoReciente, usosDe } from '../historial/historial'
import { MapaSalida } from './MapaSalida'
import {
  crearGrupo,
  guardarLugar,
  guardarSalida,
  horaCorta,
  textoDeError,
  type Grupo,
  type Lugar,
  type Persona,
  type Salida,
  type TerritorioPersonal,
} from './salidas'
import { boton, botonActivo, botonPrincipal, campo, etiqueta } from './estilos'

type Props = {
  /** La salida a cambiar, o null para una nueva. */
  salida: Salida | null
  /** Fecha con la que arranca una salida nueva. */
  fechaInicial: string
  territorios: Territorio[]
  lugares: Lugar[]
  grupos: Grupo[]
  conductores: Persona[]
  /** Las otras salidas, para avisar si un territorio ya está tomado ese día o se trabajó hace poco. */
  otras: Salida[]
  personales: TerritorioPersonal[]
  onLugarNuevo: (l: Lugar) => void
  onGrupoNuevo: (g: Grupo) => void
  onGuardada: (id: number) => void
  onCancelar: () => void
}

type ModoMapa = 'territorios' | 'lugar'

export function FormularioSalida({
  salida,
  fechaInicial,
  territorios,
  lugares,
  grupos,
  conductores,
  otras,
  personales,
  onLugarNuevo,
  onGrupoNuevo,
  onGuardada,
  onCancelar,
}: Props) {
  const auth = useAuth()
  const [fecha, setFecha] = useState(salida?.fecha ?? fechaInicial)
  const [hora, setHora] = useState(salida ? horaCorta(salida.hora) : '09:30')
  const [conductorId, setConductorId] = useState(salida?.conductor_id ?? '')
  const [lugarId, setLugarId] = useState<number | null>(salida?.lugar?.id ?? null)
  const [elegidosGrupos, setElegidosGrupos] = useState<number[]>(salida?.grupos.map((g) => g.id) ?? [])
  const [numeros, setNumeros] = useState<number[]>(salida?.territorios.map((t) => t.numero) ?? [])
  const [modo, setModo] = useState<ModoMapa>('territorios')
  const [punto, setPunto] = useState<{ lat: number; lng: number } | null>(null)
  const [nombreLugar, setNombreLugar] = useState('')
  const [direccionLugar, setDireccionLugar] = useState('')
  const [grupoNuevo, setGrupoNuevo] = useState('')
  const [numeroAgregar, setNumeroAgregar] = useState('')
  const [guardando, setGuardando] = useState(false)
  /** Los avisos que se están por confirmar; si cambian, se vuelve a preguntar. */
  const [preguntando, setPreguntando] = useState('')
  const [error, setError] = useState('')

  const delDia = otras.filter((o) => o.fecha === fecha && o.id !== salida?.id)
  const enOtraSalida = new Map<number, Salida>()
  for (const o of delDia) for (const t of o.territorios) enOtraSalida.set(t.numero, o)
  const personalPorNumero = new Map(personales.filter((p) => !p.fecha_devolucion).map((p) => [p.numero, p]))
  const ocupados = [...new Set([...enOtraSalida.keys(), ...personalPorNumero.keys()])]

  const avisos = numeros.flatMap((n) => {
    const lista: string[] = []
    const p = personalPorNumero.get(n)
    if (p) lista.push(`El ${n} lo tiene ${p.publicador} en forma personal.`)
    return lista
  })

  const usos = usosDe(otras.filter((o) => o.id !== salida?.id))
  const recientes = recientesDe(numeros, fecha, hora, usos)
  // Lo que ya estaba así en la salida guardada no se vuelve a preguntar.
  const mismoMomento = salida != null && salida.fecha === fecha && franjaDe(salida.hora) === franjaDe(hora || salida.hora)
  const porConfirmar = recientes.filter((r) => !(mismoMomento && salida.territorios.some((t) => t.numero === r.numero))).map((r) => textoReciente(r, fecha))

  function tocarTerritorio(numero: number) {
    setNumeros((ns) => (ns.includes(numero) ? ns.filter((x) => x !== numero) : [...ns, numero].sort((a, b) => a - b)))
  }

  function agregarPorNumero(e: { preventDefault: () => void }) {
    e.preventDefault()
    const n = Number(numeroAgregar)
    if (!territorios.some((t) => t.numero === n)) {
      setError(`No hay un territorio ${numeroAgregar}.`)
      return
    }
    setError('')
    if (!numeros.includes(n)) setNumeros([...numeros, n].sort((a, b) => a - b))
    setNumeroAgregar('')
  }

  async function guardarLugarNuevo() {
    if (!punto) return
    if (!nombreLugar.trim()) {
      setError('Escribí un nombre para el lugar de encuentro.')
      return
    }
    setError('')
    try {
      const id = await guardarLugar(auth.client, { id: null, nombre: nombreLugar, direccion: direccionLugar, ...punto })
      onLugarNuevo({ id, nombre: nombreLugar.trim(), direccion: direccionLugar.trim() || null, ...punto })
      setLugarId(id)
      setPunto(null)
      setNombreLugar('')
      setDireccionLugar('')
      setModo('territorios')
    } catch (err) {
      setError(textoDeError(err))
    }
  }

  async function agregarGrupo() {
    if (!grupoNuevo.trim()) return
    setError('')
    try {
      const g = await crearGrupo(auth.client, grupoNuevo)
      onGrupoNuevo(g)
      setElegidosGrupos((gs) => [...gs, g.id])
      setGrupoNuevo('')
    } catch (err) {
      setError(textoDeError(err))
    }
  }

  async function guardar(e: { preventDefault: () => void } | null, confirmado = false) {
    e?.preventDefault()
    if (!fecha || !hora) return setError('Poné la fecha y la hora de la salida.')
    if (!conductorId) return setError('Elegí quién conduce la salida.')
    setError('')
    if (porConfirmar.length > 0 && !confirmado) return setPreguntando(porConfirmar.join())
    setPreguntando('')
    setGuardando(true)
    try {
      const ids = numeros.map((n) => territorios.find((t) => t.numero === n)?.id).filter((x): x is number => x != null)
      const id = await guardarSalida(auth.client, {
        id: salida?.id ?? null,
        fecha,
        hora,
        conductorId,
        lugarId,
        grupos: elegidosGrupos,
        territorios: ids,
      })
      onGuardada(id)
    } catch (err) {
      setError(textoDeError(err))
      setGuardando(false)
    }
  }

  const lugarElegido = lugares.find((l) => l.id === lugarId)

  return (
    <form onSubmit={(e: FormEvent) => void guardar(e)} aria-label={salida ? 'Cambiar la salida' : 'Nueva salida'} className="grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
      <div className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold">{salida ? 'Cambiar la salida' : 'Nueva salida'}</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className={etiqueta}>
            Fecha
            <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
          </label>
          <label className={etiqueta}>
            Hora
            <input type="time" required value={hora} onChange={(e) => setHora(e.target.value)} className={campo} />
          </label>
        </div>

        <label className={etiqueta}>
          Conductor
          <select value={conductorId} onChange={(e) => setConductorId(e.target.value)} className={campo}>
            <option value="">Elegí quién conduce</option>
            {conductores.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-lg font-medium">Grupos</legend>
          {grupos.length === 0 && <p className="text-base text-neutral-600 dark:text-neutral-400">Todavía no hay grupos. Agregá el primero.</p>}
          <div className="flex flex-wrap gap-2">
            {grupos.map((g) => {
              const activo = elegidosGrupos.includes(g.id)
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => setElegidosGrupos((gs) => (activo ? gs.filter((x) => x !== g.id) : [...gs, g.id]))}
                  className={activo ? botonActivo : boton}
                >
                  {g.nombre}
                </button>
              )
            })}
          </div>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="grupo-nuevo">
              Nombre del grupo nuevo
            </label>
            <input
              id="grupo-nuevo"
              placeholder="Grupo nuevo"
              value={grupoNuevo}
              onChange={(e) => setGrupoNuevo(e.target.value)}
              className={campo}
            />
            <button type="button" onClick={() => void agregarGrupo()} disabled={!grupoNuevo.trim()} className={boton}>
              Agregar
            </button>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-lg font-medium">Lugar de encuentro</legend>
          <select
            aria-label="Lugar de encuentro"
            value={lugarId ?? ''}
            onChange={(e) => setLugarId(e.target.value ? Number(e.target.value) : null)}
            className={campo}
          >
            <option value="">Sin lugar todavía</option>
            {lugares.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nombre}
                {l.direccion ? ` (${l.direccion})` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setModo(modo === 'lugar' ? 'territorios' : 'lugar')}
            aria-pressed={modo === 'lugar'}
            className={modo === 'lugar' ? botonActivo : boton}
          >
            {modo === 'lugar' ? 'Listo, volver a los territorios' : 'Marcar un lugar nuevo en el mapa'}
          </button>
          {modo === 'lugar' && !punto && (
            <p className="text-base text-neutral-600 dark:text-neutral-400">Tocá el mapa donde se juntan, o tocá un punto que ya esté.</p>
          )}
          {punto && (
            <div className="flex flex-col gap-2 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700">
              <label className={etiqueta}>
                Nombre del lugar
                <input value={nombreLugar} onChange={(e) => setNombreLugar(e.target.value)} placeholder="Ej.: Casa de los Gómez" className={campo} />
              </label>
              <label className={etiqueta}>
                Dirección (opcional)
                <input value={direccionLugar} onChange={(e) => setDireccionLugar(e.target.value)} className={campo} />
              </label>
              <div className="flex gap-2">
                <button type="button" onClick={() => void guardarLugarNuevo()} className={botonPrincipal}>
                  Guardar lugar
                </button>
                <button type="button" onClick={() => setPunto(null)} className={boton}>
                  Descartar
                </button>
              </div>
            </div>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-lg font-medium">Territorios</legend>
          <p className="text-base text-neutral-600 dark:text-neutral-400">
            Tocalos en el mapa para sumarlos o sacarlos. Los naranjas ya están tomados ese día o en forma personal.
          </p>
          {numeros.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label="Territorios de la salida">
              {numeros.map((n) => (
                <li key={n}>
                  <button type="button" onClick={() => tocarTerritorio(n)} className={botonActivo} aria-label={`Sacar el territorio ${n}`}>
                    {n} ×
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-base">Todavía no elegiste territorios.</p>
          )}
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="agregar-numero">
              Número de territorio
            </label>
            <input
              id="agregar-numero"
              inputMode="numeric"
              placeholder="Número"
              value={numeroAgregar}
              onChange={(e) => setNumeroAgregar(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') agregarPorNumero(e)
              }}
              className={campo}
            />
            <button type="button" onClick={agregarPorNumero} disabled={!numeroAgregar} className={boton}>
              Sumar
            </button>
          </div>
          {avisos.length > 0 && (
            <ul className="rounded-xl bg-amber-100 px-3 py-2 text-base text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <AvisoRecientes
            recientes={recientes}
            fecha={fecha}
            hora={hora}
            territorios={territorios}
            usos={usos}
            excluidos={[...numeros, ...personalPorNumero.keys()]}
            onReemplazar={(n, por) => setNumeros((ns) => [...ns.filter((x) => x !== n), por].sort((a, b) => a - b))}
          />
        </fieldset>

        {preguntando !== '' && preguntando === porConfirmar.join() && (
          <ConfirmarRecientes textos={porConfirmar} onConfirmar={() => void guardar(null, true)} onRevisar={() => setPreguntando('')} />
        )}
        {error && (
          <p role="alert" className="text-lg text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={guardando} className={botonPrincipal}>
            {guardando ? 'Guardando…' : salida ? 'Guardar cambios' : 'Crear salida'}
          </button>
          <button type="button" onClick={onCancelar} className={boton}>
            Cancelar
          </button>
        </div>
      </div>

      <div className="lg:sticky lg:top-4 lg:self-start">
        <p className="mb-2 text-lg font-medium">
          {modo === 'lugar' ? 'Tocá el mapa para marcar el lugar de encuentro' : 'Tocá los territorios para sumarlos'}
          {lugarElegido && modo === 'territorios' ? ` · Encuentro: ${lugarElegido.nombre}` : ''}
        </p>
        <MapaSalida
          territorios={territorios}
          seleccionados={numeros}
          ocupados={ocupados}
          onTocarTerritorio={tocarTerritorio}
          lugares={lugares}
          lugarElegido={lugarId}
          onElegirLugar={(id) => {
            setLugarId(id)
            setPunto(null)
          }}
          marcandoPunto={modo === 'lugar'}
          onMarcarPunto={(lat, lng) => setPunto({ lat, lng })}
          puntoNuevo={punto}
          className="h-[60vh] min-h-[380px] w-full rounded-2xl"
        />
      </div>
    </form>
  )
}
