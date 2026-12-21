import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import type { Territorio } from '../mapa/territorios'
import { MapaSalida } from './MapaSalida'
import {
  crearPublicador,
  diasEntre,
  devolverPersonal,
  entregarPersonal,
  hoyLocal,
  textoDeError,
  type Publicador,
  type TerritorioPersonal,
} from './salidas'
import { boton, botonPrincipal, campo, etiqueta, tarjeta } from './estilos'

type Props = {
  territorios: Territorio[]
  personales: TerritorioPersonal[]
  publicadores: Publicador[]
  onCambio: () => Promise<void>
  onPublicadorNuevo: (p: Publicador) => void
}

/** Territorios entregados a un publicador en forma personal: entregar, ver quién los tiene y marcar la devolución. */
export function TerritoriosPersonales({ territorios, personales, publicadores, onCambio, onPublicadorNuevo }: Props) {
  const auth = useAuth()
  const [numero, setNumero] = useState('')
  const [publicadorId, setPublicadorId] = useState('')
  const [fecha, setFecha] = useState(hoyLocal())
  const [nuevo, setNuevo] = useState('')
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [devolviendo, setDevolviendo] = useState<number | null>(null)

  const abiertos = personales.filter((p) => !p.fecha_devolucion)
  const hoy = hoyLocal()

  async function entregar(e: FormEvent) {
    e.preventDefault()
    const n = Number(numero)
    if (!territorios.some((t) => t.numero === n)) return setMensaje({ ok: false, texto: 'Elegí el territorio: tocalo en el mapa o escribí el número.' })
    if (!publicadorId) return setMensaje({ ok: false, texto: 'Elegí a quién se lo entregás.' })
    setOcupado(true)
    try {
      await entregarPersonal(auth.client, n, Number(publicadorId), fecha)
      const quien = publicadores.find((p) => p.id === Number(publicadorId))?.nombre
      await onCambio()
      setMensaje({ ok: true, texto: `Se entregó el territorio ${n} a ${quien}.` })
      setNumero('')
      setPublicadorId('')
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    } finally {
      setOcupado(false)
    }
  }

  async function devolver(n: number) {
    setOcupado(true)
    try {
      await devolverPersonal(auth.client, n, hoyLocal())
      await onCambio()
      setMensaje({ ok: true, texto: `El territorio ${n} quedó devuelto.` })
      setDevolviendo(null)
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    } finally {
      setOcupado(false)
    }
  }

  async function agregarPublicador() {
    try {
      const p = await crearPublicador(auth.client, nuevo)
      onPublicadorNuevo(p)
      setPublicadorId(String(p.id))
      setNuevo('')
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
      <div className="flex flex-col gap-5">
        <form onSubmit={entregar} aria-label="Entregar un territorio personal" className="flex flex-col gap-3">
          <h2 className="text-2xl font-bold">Entregar un territorio</h2>
          <label className={etiqueta}>
            Territorio
            <input
              inputMode="numeric"
              placeholder="Tocalo en el mapa o escribí el número"
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
              className={campo}
            />
          </label>
          <label className={etiqueta}>
            Publicador
            <select value={publicadorId} onChange={(e) => setPublicadorId(e.target.value)} className={campo}>
              <option value="">Elegí a quién</option>
              {publicadores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="publicador-nuevo">
              Nombre del publicador nuevo
            </label>
            <input id="publicador-nuevo" placeholder="Publicador nuevo" value={nuevo} onChange={(e) => setNuevo(e.target.value)} className={campo} />
            <button type="button" onClick={() => void agregarPublicador()} disabled={!nuevo.trim()} className={boton}>
              Agregar
            </button>
          </div>
          <label className={etiqueta}>
            Fecha de entrega
            <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
          </label>
          <button type="submit" disabled={ocupado} className={botonPrincipal}>
            Entregar
          </button>
          {mensaje && (
            <p role={mensaje.ok ? 'status' : 'alert'} className={`text-lg ${mensaje.ok ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
              {mensaje.texto}
            </p>
          )}
        </form>

        <section aria-label="Territorios entregados">
          <h2 className="mb-2 text-2xl font-bold">Entregados ahora</h2>
          {abiertos.length === 0 ? (
            <p className="text-lg">No hay territorios entregados en forma personal.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {abiertos.map((p) => {
                const dias = diasEntre(p.fecha_entrega, hoy)
                return (
                  <li key={p.territorio_id} className={tarjeta}>
                    <p className="text-xl font-semibold">
                      Territorio {p.numero} · {p.publicador}
                    </p>
                    <p className="text-lg text-neutral-600 dark:text-neutral-400">
                      Desde el {fechaCorta(p.fecha_entrega)} ({dias <= 0 ? 'hoy' : dias === 1 ? 'hace 1 día' : `hace ${dias} días`})
                    </p>
                    {devolviendo === p.numero ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" disabled={ocupado} onClick={() => void devolver(p.numero)} className={botonPrincipal}>
                          Sí, lo devolvió hoy
                        </button>
                        <button type="button" onClick={() => setDevolviendo(null)} className={boton}>
                          No
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setDevolviendo(p.numero)} className={`${boton} mt-2`}>
                        Marcar devuelto
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
      <div className="lg:sticky lg:top-4 lg:self-start">
        <p className="mb-2 text-lg font-medium">Tocá un territorio para elegirlo. Los naranjas ya están entregados.</p>
        <MapaSalida
          territorios={territorios}
          seleccionados={Number(numero) ? [Number(numero)] : []}
          ocupados={abiertos.map((p) => p.numero)}
          onTocarTerritorio={(n) => setNumero(String(n))}
        />
      </div>
    </div>
  )
}

function fechaCorta(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' })
}
