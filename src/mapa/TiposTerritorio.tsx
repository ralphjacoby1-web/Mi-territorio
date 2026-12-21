import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { COLORES_TIPO, COLOR_SIN_TIPO, borrarTipo, crearTipo, editarTipo, type Territorio, type Tipo } from './territorios'

/** A qué tipo se le asignan los territorios que se tocan en el mapa (null = sacarles el tipo). */
export type Asignando = { tipo: Tipo | null } | null

const boton =
  'min-h-10 rounded-xl border border-neutral-300 px-2 py-1.5 text-sm font-medium disabled:opacity-40 dark:border-neutral-700'
const botonActivo =
  'min-h-10 rounded-xl bg-neutral-900 px-2 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-neutral-50 dark:text-neutral-900'
const campo = 'w-full min-w-0 rounded-xl border border-neutral-300 px-3 py-1.5 text-base dark:border-neutral-700 dark:bg-neutral-900'

type Props = {
  client: SupabaseClient
  tipos: Tipo[]
  territorios: Territorio[]
  onTipos: (tipos: Tipo[]) => void
  asignando: Asignando
  onAsignando: (a: Asignando) => void
}

/** Parte del panel de edición para crear, cambiar y borrar tipos, y asignarlos tocando el mapa. */
export function TiposTerritorio({ client, tipos, territorios, onTipos, asignando, onAsignando }: Props) {
  const [nombreNuevo, setNombreNuevo] = useState('')
  const [renombrando, setRenombrando] = useState<{ id: number; nombre: string } | null>(null)
  const [eligiendoColor, setEligiendoColor] = useState<number | null>(null)
  const [borrando, setBorrando] = useState<number | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)

  const cuantos = (id: number | null) => territorios.filter((t) => (t.tipo_id ?? null) === id).length
  const ordenar = (lista: Tipo[]) => [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))

  async function hacer(accion: () => Promise<void>) {
    setOcupado(true)
    setMensaje(null)
    try {
      await accion()
    } catch (err) {
      setMensaje({ ok: false, texto: err instanceof Error ? err.message : 'No se pudo guardar. Probá de nuevo.' })
    } finally {
      setOcupado(false)
    }
  }

  function crear(e: FormEvent) {
    e.preventDefault()
    const nombre = nombreNuevo.trim()
    if (!nombre) {
      setMensaje({ ok: false, texto: 'Escribí el nombre del tipo nuevo.' })
      return
    }
    const usados = new Set(tipos.map((t) => t.color))
    const color = COLORES_TIPO.find((c) => !usados.has(c)) ?? COLORES_TIPO[tipos.length % COLORES_TIPO.length]
    void hacer(async () => {
      const tipo = await crearTipo(client, nombre, color)
      onTipos(ordenar([...tipos, tipo]))
      setNombreNuevo('')
      setMensaje({ ok: true, texto: `Se creó el tipo ${tipo.nombre}.` })
    })
  }

  function renombrar(e: FormEvent) {
    e.preventDefault()
    if (!renombrando) return
    const { id, nombre } = renombrando
    if (!nombre.trim()) {
      setMensaje({ ok: false, texto: 'Escribí un nombre para el tipo.' })
      return
    }
    void hacer(async () => {
      await editarTipo(client, id, { nombre })
      onTipos(ordenar(tipos.map((t) => (t.id === id ? { ...t, nombre: nombre.trim() } : t))))
      setRenombrando(null)
    })
  }

  function cambiarColor(id: number, color: string) {
    setEligiendoColor(null)
    void hacer(async () => {
      await editarTipo(client, id, { color })
      onTipos(tipos.map((t) => (t.id === id ? { ...t, color } : t)))
    })
  }

  function borrar(id: number) {
    void hacer(async () => {
      await borrarTipo(client, id)
      if (asignando?.tipo?.id === id) onAsignando(null)
      onTipos(tipos.filter((t) => t.id !== id))
      setBorrando(null)
    })
  }

  if (asignando) {
    const nombre = asignando.tipo?.nombre ?? 'Sin tipo'
    return (
      <div>
        <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
          <span className="inline-block size-3.5 rounded-full" style={{ background: asignando.tipo?.color ?? COLOR_SIN_TIPO }} />
          Asignando: {nombre}
        </p>
        <p className="mb-2 text-sm">
          {asignando.tipo
            ? `Tocá en el mapa cada territorio que es "${nombre}". Se guarda solo, al tocarlo.`
            : 'Tocá en el mapa los territorios a los que les querés sacar el tipo.'}
        </p>
        <label htmlFor="tipo-asignando" className="mb-1 block text-sm">
          Cambiar a otro tipo
        </label>
        <select
          id="tipo-asignando"
          className={`${campo} mb-2`}
          value={asignando.tipo?.id ?? ''}
          onChange={(e) => onAsignando({ tipo: tipos.find((t) => t.id === Number(e.target.value)) ?? null })}
        >
          {tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
          <option value="">Sin tipo (sacarles el tipo)</option>
        </select>
        <button type="button" className={`${botonActivo} w-full`} onClick={() => onAsignando(null)}>
          Listo
        </button>
      </div>
    )
  }

  return (
    <div>
      {tipos.length === 0 ? (
        <p className="mb-2 text-sm">Todavía no hay tipos. Creá el primero (por ejemplo: Casas, Edificios, Negocios).</p>
      ) : (
        <ul className="mb-2 space-y-1.5">
          {tipos.map((t) => (
            <li key={t.id} className="rounded-xl border border-neutral-200 p-1.5 dark:border-neutral-700">
              {renombrando?.id === t.id ? (
                <form onSubmit={renombrar} className="flex gap-1.5">
                  <label htmlFor={`renombrar-${t.id}`} className="sr-only">
                    Nombre nuevo del tipo {t.nombre}
                  </label>
                  <input
                    id={`renombrar-${t.id}`}
                    className={campo}
                    value={renombrando.nombre}
                    autoFocus
                    onChange={(e) => setRenombrando({ id: t.id, nombre: e.target.value })}
                  />
                  <button type="submit" className={botonActivo} disabled={ocupado}>
                    Guardar
                  </button>
                  <button type="button" className={boton} onClick={() => setRenombrando(null)}>
                    No
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Cambiar el color de ${t.nombre}`}
                    aria-expanded={eligiendoColor === t.id}
                    onClick={() => setEligiendoColor(eligiendoColor === t.id ? null : t.id)}
                    className="size-8 shrink-0 rounded-full border-2 border-white shadow ring-1 ring-neutral-300 dark:border-neutral-900 dark:ring-neutral-600"
                    style={{ background: t.color }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {t.nombre} <span className="font-normal text-neutral-500">({cuantos(t.id)})</span>
                  </span>
                  <button type="button" className={boton} disabled={ocupado} onClick={() => {
                      setMensaje(null)
                      onAsignando({ tipo: t })
                    }}>
                    Asignar
                  </button>
                  <button
                    type="button"
                    className={boton}
                    aria-label={`Cambiar el nombre de ${t.nombre}`}
                    onClick={() => setRenombrando({ id: t.id, nombre: t.nombre })}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className={`${boton} text-red-700 dark:text-red-400`}
                    aria-label={`Borrar el tipo ${t.nombre}`}
                    onClick={() => setBorrando(t.id)}
                  >
                    ✕
                  </button>
                </div>
              )}
              {eligiendoColor === t.id && (
                <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={`Colores para ${t.nombre}`}>
                  {COLORES_TIPO.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Color ${c}`}
                      aria-pressed={c === t.color}
                      onClick={() => cambiarColor(t.id, c)}
                      className={`size-8 rounded-full ${c === t.color ? 'ring-2 ring-neutral-900 ring-offset-2 dark:ring-neutral-50 dark:ring-offset-neutral-900' : ''}`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              )}
              {borrando === t.id && (
                <div role="alertdialog" aria-label="Confirmar" className="mt-1.5 rounded-xl bg-red-50 p-2 dark:bg-red-950">
                  <p className="mb-2 text-sm">
                    ¿Borrar el tipo {t.nombre}?
                    {cuantos(t.id) > 0 ? ` Los ${cuantos(t.id)} territorios que lo tienen quedan sin tipo.` : ''}
                  </p>
                  <div className="flex gap-1.5">
                    <button type="button" className={`${botonActivo} bg-red-700 dark:bg-red-400`} disabled={ocupado} onClick={() => borrar(t.id)}>
                      Sí, borrarlo
                    </button>
                    <button type="button" className={boton} onClick={() => setBorrando(null)}>
                      No
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {tipos.length > 0 && cuantos(null) > 0 && (
        <p className="mb-2 text-sm text-neutral-600 dark:text-neutral-400">
          {cuantos(null)} {cuantos(null) === 1 ? 'territorio sin tipo' : 'territorios sin tipo'} (en gris en el mapa).
        </p>
      )}
      <form onSubmit={crear} className="flex gap-1.5">
        <label htmlFor="tipo-nuevo" className="sr-only">
          Nombre del tipo nuevo
        </label>
        <input id="tipo-nuevo" placeholder="Tipo nuevo" value={nombreNuevo} onChange={(e) => setNombreNuevo(e.target.value)} className={campo} />
        <button type="submit" className={boton} disabled={ocupado}>
          Crear tipo
        </button>
      </form>
      {mensaje && (
        <p role={mensaje.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${mensaje.ok ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
          {mensaje.texto}
        </p>
      )}
    </div>
  )
}
