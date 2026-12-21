import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { cargarCalles, esquinasRecomendadas, type Calles, type Esquina } from '../calles/calles'
import type { Territorio } from '../mapa/territorios'
import { boton, botonPrincipal, campo, etiqueta, tarjeta } from '../salidas/estilos'
import { MapaSalida } from '../salidas/MapaSalida'
import { fechaDeSalida, guardarLugar, textoDeError, type Grupo, type Lugar, type Persona, type TerritorioPersonal } from '../salidas/salidas'
import { faltaEnFila, guardarSemana, leerNumeros, type FilaSemana } from './planilla'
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
  onLugarNuevo: (l: Lugar) => void
  onGuardada: () => void
  onCancelar?: () => void
}

/** Se completan todas las salidas de la semana y se guardan juntas. */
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
  onLugarNuevo,
  onGuardada,
  onCancelar,
}: Props) {
  const auth = useAuth()
  const [filas, setFilas] = useState(filasIniciales)
  const [calles, setCalles] = useState<Calles | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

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
  const lista = completas === filas.length

  async function guardar() {
    setError('')
    setGuardando(true)
    try {
      await guardarSemana(auth.client, lunes, filas, numeroAId)
      onGuardada()
    } catch (err) {
      setError(textoDeError(err))
      setGuardando(false)
    }
  }

  const fechas = [...new Set(filas.map((f) => f.fecha))]

  return (
    <div className="flex flex-col gap-6">
      {fechas.map((fecha) => (
        <section key={fecha} aria-label={fechaDeSalida(fecha)}>
          <h2 className="mb-2 text-2xl font-bold">{fechaDeSalida(fecha)}</h2>
          <div className="grid gap-3 xl:grid-cols-2">
            {filas
              .filter((f) => f.fecha === fecha)
              .map((f) => (
                <EditorFila
                  key={f.clave}
                  fila={f}
                  otras={filas.filter((o) => o.clave !== f.clave)}
                  {...{ territorios, lugares, grupos, conductores, personales, calles, onLugarNuevo }}
                  onCambiar={(c) => cambiar(f.clave, c)}
                />
              ))}
          </div>
        </section>
      ))}

      <div className="sticky bottom-0 z-[600] -mx-3 flex flex-wrap items-center gap-3 border-t border-neutral-200 bg-white px-3 py-3 sm:-mx-5 sm:px-5 dark:border-neutral-800 dark:bg-neutral-950">
        <p role="status" className="text-lg font-medium">
          {lista ? `Las ${filas.length} salidas están completas.` : `${completas} de ${filas.length} salidas completas.`}
        </p>
        <button type="button" disabled={!lista || guardando} onClick={() => void guardar()} className={botonPrincipal}>
          {guardando ? 'Guardando…' : nueva ? 'Crear la semana' : 'Guardar cambios'}
        </button>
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

function EditorFila({
  fila,
  otras,
  territorios,
  lugares,
  grupos,
  conductores,
  personales,
  calles,
  onLugarNuevo,
  onCambiar,
}: {
  fila: FilaSemana
  otras: FilaSemana[]
  territorios: Territorio[]
  lugares: Lugar[]
  grupos: Grupo[]
  conductores: Persona[]
  personales: TerritorioPersonal[]
  calles: Calles | null
  onLugarNuevo: (l: Lugar) => void
  onCambiar: (c: Partial<FilaSemana>) => void
}) {
  const auth = useAuth()
  const [texto, setTexto] = useState(fila.territorios.join('-'))
  const [enMapa, setEnMapa] = useState(false)
  const [punto, setPunto] = useState<{ lat: number; lng: number } | null>(null)
  const [nombre, setNombre] = useState('')
  const [direccion, setDireccion] = useState('')
  const [error, setError] = useState('')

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
    if (otras.some((o) => !o.telefono && o.territorios.includes(n))) lista.push(`El ${n} está en otra salida de esta semana.`)
    const p = personales.find((x) => x.numero === n && !x.fecha_devolucion)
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
      <div className="grid grid-cols-[145px_1fr] gap-3">
        <label className={etiqueta}>
          Hora
          <input type="time" value={fila.hora} onChange={(e) => onCambiar({ hora: e.target.value })} className={campo} />
        </label>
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
      </div>
      <SelectorGrupos grupos={grupos} toda={fila.toda} elegidos={fila.grupos} onCambiar={onCambiar} />
      <label className="flex items-center gap-2 text-lg">
        <input type="checkbox" className="size-5" checked={fila.telefono} onChange={(e) => onCambiar({ telefono: e.target.checked })} />
        Por teléfono (Zoom, sin territorio)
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
                  onCambiar({ territorios: leerNumeros(e.target.value).filter((n) => territorios.some((t) => t.numero === n)) })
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
                className="h-[45vh] min-h-[300px] w-full rounded-2xl"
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
                <p className="text-base text-neutral-600 dark:text-neutral-400">Tocá el mapa donde se juntan.</p>
              )}
            </div>
          )}
        </>
      )}
      {!fila.telefono && (inexistentes.length > 0 || avisos.length > 0) && (
        <ul className="rounded-xl bg-amber-100 px-3 py-2 text-base text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {inexistentes.map((n) => (
            <li key={n}>No hay un territorio {n}.</li>
          ))}
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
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
